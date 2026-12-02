import express from "express";
import rateLimit from "../middleware/rateLimit.middleware.js";
import { decideLeaveAction, viewLeaveAction } from "../controllers/leaveAction.controller.js";

// Approve/Reject links from leave emails. No login: the personal link is the
// proof, so these are rate-limited per IP address like the password reset.
const router = express.Router();

const actionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: "Too many attempts. Wait a few minutes and try again.",
});

router.post("/view", actionLimiter, viewLeaveAction);
router.post("/decide", actionLimiter, decideLeaveAction);

export default router;
