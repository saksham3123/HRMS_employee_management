import express from "express";
import authMiddleware from "../middleware/auth.middleware.js";
import rateLimit from "../middleware/rateLimit.middleware.js";
import { decideLeaveAction, viewLeaveAction } from "../controllers/leaveAction.controller.js";

// Approve/Reject links from leave emails. The person must be signed in, and
// the link must be the one emailed to them (checked in the controller).
// Still rate-limited per IP address, like the password reset.
const router = express.Router();

const actionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: "Too many attempts. Wait a few minutes and try again.",
});

router.post("/view", actionLimiter, authMiddleware, viewLeaveAction);
router.post("/decide", actionLimiter, authMiddleware, decideLeaveAction);

export default router;
