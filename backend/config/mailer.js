import nodemailer from "nodemailer";
import prisma from "./prisma.js";
import { decryptSecret, hasSecretKey } from "./secretBox.js";
import { assertPublicSmtpHost } from "../helpers/smtpHost.helper.js";

// Email sending, "bring your own SMTP": every company enters its own mail
// server in Settings -> Email (smtp_settings table) and its emails go out
// through it. PeopleDesk has no mail account of its own, so a company that
// hasn't set up SMTP simply gets no emails; nothing else is affected.

// One pooled connection per company, rebuilt when its settings change.
// organizationId -> {
//   version,   settings.updated_at the transporter was built from
//   expiresAt, rebuilt after this so the host's IP is looked up again
//   ready,     Promise of the transporter (null if it couldn't be built)
//   users,     sends using it right now
//   retired,   replaced or removed; closed once users reaches 0
// }
// ready is stored before anything is awaited, so emails sent at the same
// time share one transporter instead of each building their own.
const cache = new Map();

const MAX_AGE_MS = 10 * 60 * 1000;

const CONNECTION_TIMEOUTS = {
    connectionTimeout: 10_000, // TCP connect
    greetingTimeout: 10_000,   // server's first reply
    socketTimeout: 20_000,     // idle connection
};

// nodemailer options for the three encryption modes. address is the IP that
// assertPublicSmtpHost checked: we connect to it directly (so DNS can't
// change in between) and still check the certificate against the host name.
export const transportOptions = (settings, password, address) => ({
    host: address,
    servername: settings.host,
    port: settings.port,
    secure: settings.encryption === "ssl",          // TLS from the first byte (465)
    requireTLS: settings.encryption === "starttls", // must upgrade with STARTTLS (587)
    ignoreTLS: settings.encryption === "none",      // plain (25), not recommended
    auth: { user: settings.username, pass: password },
    ...CONNECTION_TIMEOUTS,
});

const loadSettings = (organizationId) =>
    prisma.smtp_settings.findUnique({ where: { organization_id: organizationId } });

// Close a retired transporter once nothing is sending through it.
const closeIfIdle = (entry) => {
    if (entry.retired && entry.users === 0 && !entry.closed) {
        entry.closed = true;
        entry.ready.then((transporter) => transporter?.close()).catch(() => {});
    }
};

const release = (entry) => {
    entry.users -= 1;
    closeIfIdle(entry);
};

// Forget a company's cached connection (call after its settings change).
// Emails already going out through it finish first.
export const clearMailerCache = (organizationId) => {
    const entry = cache.get(organizationId);
    if (entry) {
        cache.delete(organizationId);
        entry.retired = true;
        closeIfIdle(entry);
    }
};

// Never rejects: null means this company can't send email right now.
const buildTransporter = async (organizationId, settings) => {
    try {
        const address = await assertPublicSmtpHost(settings.host);
        const password = decryptSecret(settings.password_encrypted);
        return nodemailer.createTransport({
            ...transportOptions(settings, password, address),
            pool: true,
            maxConnections: 2,
            maxMessages: 100,
        });
    } catch (error) {
        console.error(`Email for organization ${organizationId} is unavailable:`, error.message);
        return null;
    }
};

// The company's settings and transporter, held until release(entry); or
// null if it can't send email.
const acquire = async (organizationId) => {
    let settings;
    try {
        settings = await loadSettings(organizationId);
    } catch (error) {
        console.error(`Email settings for organization ${organizationId} couldn't be loaded:`, error.message);
        return null;
    }

    if (!settings || !settings.is_active || !hasSecretKey()) {
        clearMailerCache(organizationId);
        return null;
    }

    const version = settings.updated_at.getTime();
    let entry = cache.get(organizationId);

    // A newer entry than these settings (they were saved while we loaded)
    // is kept; only older or expired ones are replaced.
    if (entry && (entry.version < version || entry.expiresAt <= Date.now())) {
        clearMailerCache(organizationId);
        entry = undefined;
    }

    if (!entry) {
        entry = {
            version,
            expiresAt: Date.now() + MAX_AGE_MS,
            ready: buildTransporter(organizationId, settings),
            users: 0,
            retired: false,
        };
        cache.set(organizationId, entry);
    }

    entry.users += 1;
    const transporter = await entry.ready;

    if (!transporter) {
        // Don't keep a failure: the next email tries again.
        if (cache.get(organizationId) === entry) clearMailerCache(organizationId);
        release(entry);
        return null;
    }

    return { entry, settings, transporter };
};

// Runs fn(send) with the company's mail connection, looking the settings up
// once however many emails fn sends. send({ to, subject, text, html })
// resolves to true or false and never throws. Resolves to false without
// calling fn if the company can't send email.
export const withMailer = async (organizationId, fn) => {
    const lease = await acquire(organizationId);
    if (!lease) return false;

    const { entry, settings, transporter } = lease;
    const send = async ({ to, subject, text, html }) => {
        try {
            await transporter.sendMail({
                from: { name: settings.from_name, address: settings.from_email },
                replyTo: settings.reply_to || undefined,
                to,
                subject,
                text,
                html,
            });
            return true;
        } catch (error) {
            console.error(`Email to ${to} (organization ${organizationId}) failed:`, error.message);
            return false;
        }
    };

    try {
        return await fn(send);
    } finally {
        release(entry);
    }
};

// true if the company can actually send email right now: active settings,
// a readable password and an allowed host (not just is_active).
// Never throws.
export const isMailEnabled = (organizationId) => withMailer(organizationId, async () => true);

// Sends one email for a company through its own SMTP server.
// Never throws: failures are logged and false is returned, so a failed
// email never stops an employee being added or a leave being approved.
export const sendMail = ({ organizationId, ...message }) =>
    withMailer(organizationId, (send) => send(message));

// Turns nodemailer errors into something a company admin can act on.
export const describeMailError = (error, settings) => {
    const message = String(error?.message ?? "");
    const where = settings ? `${settings.host}:${settings.port}` : "the server";

    if (error?.code === "EAUTH" || error?.responseCode === 535) {
        return "Login failed: check the SMTP username and password (some providers need an app password).";
    }
    if (/wrong version number|ssl3_get_record|packet length too long|unknown protocol/i.test(message)) {
        return "The encryption doesn't match the port. Usually it's SSL/TLS with 465, or STARTTLS with 587.";
    }
    if (/certificate|self[- ]signed|altnames/i.test(message)) {
        return `The server's security certificate isn't valid for ${settings?.host ?? "this host"}.`;
    }
    if (error?.code === "EDNS" || /ENOTFOUND|EAI_AGAIN/.test(message)) {
        return `The host "${settings?.host ?? ""}" couldn't be found. Check the SMTP host name.`;
    }
    if (["ETIMEDOUT", "ECONNECTION", "ESOCKET"].includes(error?.code) || /ECONNREFUSED|ETIMEDOUT|Greeting never received/i.test(message)) {
        return `Couldn't connect to ${where}. Check the host, port and encryption, and that the server allows connections.`;
    }
    if (error?.code === "EENVELOPE" || [550, 551, 553, 554].includes(error?.responseCode)) {
        return "The server refused the sender or recipient. Check that the From email belongs to this SMTP account.";
    }
    return message.slice(0, 300) || "Sending failed for an unknown reason.";
};

// Startup check (index.js). Emails need SMTP_SECRET_KEY to read the saved
// SMTP passwords; everything else works without it.
export const verifyMailer = () => {
    if (hasSecretKey()) {
        console.log("Email: each company uses its own SMTP settings (Settings -> Email)");
    } else {
        console.warn("Email is off: set SMTP_SECRET_KEY in .env (32 random bytes, base64) so companies can save SMTP settings.");
    }
};
