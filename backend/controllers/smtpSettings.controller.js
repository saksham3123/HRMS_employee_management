import nodemailer from "nodemailer";
import prisma from "../config/prisma.js";
import { decryptSecret, encryptSecret, hasSecretKey } from "../config/secretBox.js";
import { clearMailerCache, describeMailError, transportOptions } from "../config/mailer.js";
import { ALLOWED_SMTP_PORTS, assertPublicSmtpHost } from "../helpers/smtpHost.helper.js";

// Settings -> Email (SMTP), company admins only (admin.route.js).
// Each company stores its own mail server here; PeopleDesk sends that
// company's emails through it. The password is encrypted at rest and is
// never sent back to the browser.

const ENCRYPTIONS = ["ssl", "starttls", "none"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// host names (smtp.zoho.in) or IPv4 addresses
const HOST_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

const text = (value) => (typeof value === "string" ? value.trim() : "");

// What the browser may see: everything except the password.
const toPublic = (settings) => ({
    host: settings.host,
    port: settings.port,
    encryption: settings.encryption,
    username: settings.username,
    from_name: settings.from_name,
    from_email: settings.from_email,
    reply_to: settings.reply_to,
    is_active: settings.is_active,
    has_password: Boolean(settings.password_encrypted),
    last_tested_at: settings.last_tested_at,
    last_test_ok: settings.last_test_ok,
    last_test_error: settings.last_test_error,
    updated_at: settings.updated_at,
    updated_by: settings.user?.name ?? null,
});

const findSettings = (organizationId) =>
    prisma.smtp_settings.findUnique({
        where: { organization_id: organizationId },
        include: { user: { select: { name: true } } },
    });

// GET /api/admin/smtp
export const getSmtpSettings = async (req, res) => {
    try {
        const settings = await findSettings(req.user.organizationId);
        return res.status(200).json({
            settings: settings ? toPublic(settings) : null,
            allowed_ports: ALLOWED_SMTP_PORTS,
        });
    } catch (error) {
        console.error("Get SMTP settings error:", error);
        return res.status(500).json({ message: "Failed to load email settings" });
    }
};

// PUT /api/admin/smtp
// { host, port, encryption, username, password?, from_name, from_email, reply_to?, is_active? }
// password is required the first time; leave it out later to keep the saved one.
export const saveSmtpSettings = async (req, res) => {
    try {
        if (!hasSecretKey()) {
            return res.status(503).json({
                message: "Email settings can't be saved yet: the server's SMTP_SECRET_KEY isn't set. Ask the PeopleDesk administrator.",
            });
        }

        const body = req.body ?? {};
        const host = text(body.host).toLowerCase();
        const port = Number(body.port);
        const encryption = text(body.encryption).toLowerCase();
        const username = text(body.username);
        const password = typeof body.password === "string" ? body.password : "";
        const fromName = text(body.from_name);
        const fromEmail = text(body.from_email).toLowerCase();
        const replyTo = text(body.reply_to).toLowerCase();
        const isActive = body.is_active === undefined ? true : body.is_active === true;

        const errors = [];
        if (!HOST_PATTERN.test(host)) errors.push("Enter a valid SMTP host, e.g. smtp.zoho.in");
        if (!ALLOWED_SMTP_PORTS.includes(port)) errors.push(`Port must be one of ${ALLOWED_SMTP_PORTS.join(", ")}`);
        if (!ENCRYPTIONS.includes(encryption)) errors.push("Encryption must be SSL/TLS, STARTTLS or None");
        if (!username || username.length > 255) errors.push("Enter the SMTP username");
        if (password.length > 500) errors.push("Password is too long");
        if (!fromName || fromName.length > 150) errors.push("Enter a From name (up to 150 characters)");
        if (!EMAIL_PATTERN.test(fromEmail) || fromEmail.length > 255) errors.push("Enter a valid From email");
        if (replyTo && (!EMAIL_PATTERN.test(replyTo) || replyTo.length > 255)) errors.push("Enter a valid Reply-to email, or leave it empty");
        if (typeof body.is_active !== "undefined" && typeof body.is_active !== "boolean") errors.push("is_active must be true or false");

        const existing = await prisma.smtp_settings.findUnique({
            where: { organization_id: req.user.organizationId },
            select: { host: true, port: true, encryption: true, username: true },
        });
        if (!existing && !password) errors.push("Enter the SMTP password");

        // The saved password only goes to the server it was entered for.
        // Otherwise an admin could point the settings at their own server and
        // receive it on the next test, without ever knowing it.
        if (
            existing &&
            !password &&
            (existing.host !== host ||
                existing.port !== port ||
                existing.encryption !== encryption ||
                existing.username !== username)
        ) {
            errors.push("Enter the SMTP password again when you change the host, port, encryption or username");
        }

        if (errors.length) {
            return res.status(400).json({ message: errors[0], errors });
        }

        try {
            await assertPublicSmtpHost(host);
        } catch (hostError) {
            return res.status(400).json({ message: hostError.message });
        }

        const data = {
            host,
            port,
            encryption,
            username,
            from_name: fromName,
            from_email: fromEmail,
            reply_to: replyTo || null,
            is_active: isActive,
            user_id: req.user.userId,
            updated_at: new Date(),
            // Settings changed, so the last test result no longer applies.
            last_tested_at: null,
            last_test_ok: null,
            last_test_error: null,
            ...(password && { password_encrypted: encryptSecret(password) }),
        };

        // Not upsert: its "create" half would need a password even when the
        // admin is only editing other fields of existing settings.
        if (existing) {
            await prisma.smtp_settings.update({
                where: { organization_id: req.user.organizationId },
                data,
            });
        } else {
            await prisma.smtp_settings.create({
                data: { ...data, organization_id: req.user.organizationId },
            });
        }

        clearMailerCache(req.user.organizationId);

        const saved = await findSettings(req.user.organizationId);
        return res.status(200).json({
            message: "Email settings saved. Send a test email to check them.",
            settings: toPublic(saved),
        });
    } catch (error) {
        console.error("Save SMTP settings error:", error);
        return res.status(500).json({ message: "Failed to save email settings" });
    }
};

// POST /api/admin/smtp/test   { to? }  (default: the admin's own email)
// Connects with the saved settings, sends one test email, records the result.
export const testSmtpSettings = async (req, res) => {
    const organizationId = req.user.organizationId;
    let settings;

    const record = (ok, error = null) =>
        prisma.smtp_settings.update({
            where: { organization_id: organizationId },
            data: { last_tested_at: new Date(), last_test_ok: ok, last_test_error: error },
        });

    try {
        settings = await prisma.smtp_settings.findUnique({ where: { organization_id: organizationId } });
        if (!settings) {
            return res.status(400).json({ message: "Save the email settings first, then send a test." });
        }

        const admin = await prisma.users.findUnique({
            where: { id: req.user.userId },
            select: { email: true, organization: { select: { name: true } } },
        });
        const to = text(req.body?.to).toLowerCase() || admin.email;
        if (!EMAIL_PATTERN.test(to)) {
            return res.status(400).json({ message: "Enter a valid email address to send the test to." });
        }

        let password;
        try {
            password = decryptSecret(settings.password_encrypted);
        } catch {
            const message = "The saved password can't be read (the server's encryption key changed). Enter the password again and save.";
            await record(false, message);
            return res.status(400).json({ message });
        }

        let address;
        try {
            address = await assertPublicSmtpHost(settings.host);
        } catch (hostError) {
            await record(false, hostError.message);
            return res.status(400).json({ message: hostError.message });
        }

        // A one-off connection (not the shared pool), closed afterwards.
        // It goes to the checked address, never the name again.
        const transporter = nodemailer.createTransport(transportOptions(settings, password, address));
        try {
            await transporter.verify();
            await transporter.sendMail({
                from: { name: settings.from_name, address: settings.from_email },
                replyTo: settings.reply_to || undefined,
                to,
                subject: "PeopleDesk test email",
                text: `This is a test email from ${admin.organization.name}'s PeopleDesk. Your email settings work.`,
                html: `<p>This is a test email from <strong>${admin.organization.name.replace(/[<>&"]/g, "")}</strong>'s PeopleDesk.</p><p>Your email settings work.</p>`,
            });
        } finally {
            transporter.close();
        }

        await record(true);
        return res.status(200).json({ message: `Test email sent to ${to}. Check that inbox (and spam).` });
    } catch (error) {
        const message = describeMailError(error, settings);
        if (settings) {
            await record(false, message.slice(0, 500)).catch(() => {});
        }
        console.error("SMTP test failed:", error.message);
        return res.status(400).json({ message });
    }
};

// DELETE /api/admin/smtp  -- removes the settings; the company stops getting emails.
export const deleteSmtpSettings = async (req, res) => {
    try {
        await prisma.smtp_settings.deleteMany({ where: { organization_id: req.user.organizationId } });
        clearMailerCache(req.user.organizationId);
        return res.status(200).json({ message: "Email settings removed. This company won't send emails until they're set up again." });
    } catch (error) {
        console.error("Delete SMTP settings error:", error);
        return res.status(500).json({ message: "Failed to remove email settings" });
    }
};