import bcrypt from "bcrypt"
import crypto from "crypto"
import prisma from "../config/prisma.js";
import { sendPasswordResetEmail } from "../helpers/notify.helper.js";

// How long a reset link works.
const RESET_MINUTES = 30;

// Only the hash is stored (see the password_resets model).
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// POST /api/users/forgot-password  { email, slug? }
// Always gives the same answer, so nobody can use it to check which emails
// have accounts.
export const forgotPassword = async (req, res) => {
    const answer = {
        message: "If an account exists for that email, a reset link has been sent to it.",
    };

    try {
        const { email, slug } = req.body ?? {};

        if (typeof email !== "string" || !email.trim()) {
            return res.status(400).json({ message: "Email is required" });
        }

        // No req.db here: nobody is logged in, so this looks across every
        // company (emails are unique across all of them).
        const user = await prisma.users.findFirst({
            where: { email: { equals: email.trim(), mode: "insensitive" } },
            select: {
                id: true,
                name: true,
                email: true,
                is_active: true,
                organization_id: true,
                organization: { select: { slug: true, status: true } },
            },
        });

        // Same rules as login: a company's page only handles its own users.
        if (
            !user ||
            !user.is_active ||
            user.organization.status !== "active" ||
            (slug !== undefined && user.organization.slug !== slug)
        ) {
            return res.status(200).json(answer);
        }

        const token = crypto.randomBytes(32).toString("hex");

        await prisma.$transaction([
            // Only the newest link works.
            prisma.password_resets.updateMany({
                where: { user_id: user.id, used_at: null },
                data: { used_at: new Date() },
            }),
            prisma.password_resets.create({
                data: {
                    user_id: user.id,
                    token_hash: hashToken(token),
                    expires_at: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
                },
            }),
        ]);

        // In the background: the response doesn't wait for the mail server.
        sendPasswordResetEmail(user.organization_id, {
            name: user.name,
            email: user.email,
            token,
            minutes: RESET_MINUTES,
        });

        return res.status(200).json(answer);
    } catch (error) {
        console.error("Forgot password error:", error);
        return res.status(500).json({ message: "Failed to start password reset" });
    }
};

// POST /api/users/reset-password  { token, newPassword }
export const resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body ?? {};

        if (typeof token !== "string" || !token || typeof newPassword !== "string" || !newPassword) {
            return res.status(400).json({ message: "Reset link and new password are required" });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({ message: "New password must be at least 8 characters" });
        }

        // bcrypt only uses the first 72 bytes (same rule as changePassword).
        if (Buffer.byteLength(newPassword, "utf8") > 72) {
            return res.status(400).json({ message: "New password is too long (max 72 characters)" });
        }

        const invalid = { status: 400, body: { message: "This reset link is invalid or has expired" } };

        // Check the link before hashing: bcrypt is slow on purpose, so a
        // made-up token shouldn't cost a hash.
        const reset = await prisma.password_resets.findUnique({
            where: { token_hash: hashToken(token) },
            select: {
                id: true,
                user_id: true,
                expires_at: true,
                used_at: true,
                user: {
                    select: {
                        is_active: true,
                        organization: { select: { status: true } },
                    },
                },
            },
        });

        // Same rules as login: no resets for suspended companies.
        if (
            !reset ||
            reset.used_at ||
            reset.expires_at <= new Date() ||
            !reset.user.is_active ||
            reset.user.organization.status !== "active"
        ) {
            return res.status(invalid.status).json(invalid.body);
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        const result = await prisma.$transaction(async (tx) => {
            // Mark it used only if nobody else just did (two clicks at once)
            // and it didn't expire while hashing.
            const claimed = await tx.password_resets.updateMany({
                where: { id: reset.id, used_at: null, expires_at: { gt: new Date() } },
                data: { used_at: new Date() },
            });

            if (claimed.count === 0) {
                return invalid;
            }

            // password_changed_at signs out every device (auth middleware).
            await tx.users.update({
                where: { id: reset.user_id },
                data: {
                    password: hashedPassword,
                    password_changed_at: new Date(),
                    must_change_password: false,
                    updated_at: new Date(),
                },
            });

            return { status: 200, body: { message: "Password reset. You can now sign in." } };
        });

        return res.status(result.status).json(result.body);
    } catch (error) {
        console.error("Reset password error:", error);
        return res.status(500).json({ message: "Failed to reset password" });
    }
};
