import crypto from "node:crypto";

// Reversible encryption for secrets PeopleDesk has to use later, like a
// company's SMTP password. (Login passwords use bcrypt instead: those only
// ever need checking, never reading back.)
//
// AES-256-GCM with a key that lives only in .env, never in the database:
//   SMTP_SECRET_KEY=<32 random bytes, base64>
// Make one with:
//   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
//
// Stored format: "v1:<iv>:<auth tag>:<ciphertext>" (base64 parts).
// GCM's auth tag means a tampered value, or a different key, fails loudly
// instead of decrypting to garbage.

const VERSION = "v1";

const getKey = () => {
    const raw = process.env.SMTP_SECRET_KEY;
    if (!raw) {
        throw new Error("SMTP_SECRET_KEY is not set in .env");
    }
    const key = Buffer.from(raw, "base64");
    if (key.length !== 32) {
        throw new Error("SMTP_SECRET_KEY must be 32 bytes, base64-encoded");
    }
    return key;
};

// true when SMTP_SECRET_KEY is present and the right length.
export const hasSecretKey = () => {
    try {
        getKey();
        return true;
    } catch {
        return false;
    }
};

export const encryptSecret = (plainText) => {
    const iv = crypto.randomBytes(12); // new random IV every time
    const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(":");
};

// Throws if the value was changed or the key is different from the one
// used to encrypt it.
export const decryptSecret = (stored) => {
    const [version, iv, tag, data] = String(stored).split(":");
    if (version !== VERSION || !iv || !tag || !data) {
        throw new Error("Unrecognised encrypted value");
    }
    const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
};