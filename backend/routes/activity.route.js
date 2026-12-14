import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import prisma from "../config/prisma.js";
import authenticate from "../middleware/auth.middleware.js";
import { userHasPermission } from "../middleware/permission.middleware.js";

const router = Router();
const idleSeconds = 10;
const staleMs = 90_000;
const secret = () => randomBytes(32).toString("base64url");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const isSecret = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const enabledUser = { is_active: true, must_change_password: false, organization: { status: "active" } };
const view = {
  id: true, label: true, status: true, last_seen_at: true, created_at: true,
  user: { select: { id: true, name: true, password_changed_at: true } },
};

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.post("/pair", async (req, res) => {
  const code = req.body?.code;
  if (!isSecret(code)) return res.status(400).json({ message: "Enter a valid pairing code." });
  const token = secret();
  const updated = await prisma.activity_devices.updateMany({
    where: { pairing_hash: hash(code), pairing_expires_at: { gt: new Date() }, user: enabledUser },
    data: { pairing_hash: null, token_hash: hash(token) },
  });
  if (!updated.count) return res.status(401).json({ message: "Pairing code expired or already used." });
  res.json({ token });
});

router.post("/report", async (req, res) => {
  const token = req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!isSecret(token)) return res.status(401).json({ message: "Pair this device first." });
  const status = req.body?.status;
  if (!["active", "idle", "locked", "unknown"].includes(status)) {
    return res.status(400).json({ message: "Invalid activity status." });
  }
  const tokenHash = hash(token);
  const device = await prisma.activity_devices.findUnique({
    where: { token_hash: tokenHash },
    select: { id: true, created_at: true },
  });
  const updated = device && await prisma.activity_devices.updateMany({
    where: {
      id: device.id,
      token_hash: tokenHash,
      user: {
        ...enabledUser,
        OR: [{ password_changed_at: null }, { password_changed_at: { lte: device.created_at } }],
      },
    },
    data: { status, last_seen_at: new Date() },
  });
  if (!updated?.count) return res.status(401).json({ message: "Device access expired. Pair again." });
  res.json({ idleSeconds });
});

router.use(authenticate);

router.get("/devices", async (req, res) => {
  const { userId, organizationId } = req.user;
  const canViewCompany = req.query.scope !== "mine" && await userHasPermission(userId, "attendance.view.all");
  const devices = await prisma.activity_devices.findMany({
    where: {
      token_hash: { not: null },
      user: { ...enabledUser, organization_id: organizationId, ...(!canViewCompany && { id: userId }) },
    },
    select: view,
    orderBy: [{ user: { name: "asc" } }, { label: "asc" }],
  });
  const cutoff = Date.now() - staleMs;
  res.json({
    devices: devices.map((device) => ({
      id: device.id,
      label: device.label,
      employee: device.user.name,
      own: device.user.id === userId,
      status: device.user.password_changed_at > device.created_at || !(device.last_seen_at?.getTime() > cutoff)
        ? "unknown" : device.status,
      lastSeen: device.last_seen_at,
    })), idleSeconds
  });
});

router.post("/devices", async (req, res) => {
  const label = typeof req.body?.label === "string" ? req.body.label.trim() : "";
  if (!label || label.length > 80) return res.status(400).json({ message: "Enter a device name up to 80 characters." });
  const code = secret();
  const expiresAt = new Date(Date.now() + 10 * 60_000);
  await prisma.activity_devices.deleteMany({
    where: { user_id: req.user.userId, token_hash: null, pairing_expires_at: { lte: new Date() } },
  });
  await prisma.activity_devices.create({
    data: { user_id: req.user.userId, label, pairing_hash: hash(code), pairing_expires_at: expiresAt },
  });
  res.status(201).json({ code, expiresAt });
});

router.delete("/devices/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
  const result = await prisma.activity_devices.deleteMany({ where: { id, user_id: req.user.userId } });
  res.sendStatus(result.count ? 204 : 404);
});

export default router;
