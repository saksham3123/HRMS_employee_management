import express from "express"
import { loginUser , getProfile , updateProfile, changePassword } from "../controllers/user.controller.js"

import { forgotPassword , resetPassword } from "../controllers/passwordReset.controller.js"
import rateLimit from "../middleware/rateLimit.middleware.js"

import authMiddleware from "../middleware/auth.middleware.js"
import userValidation from "../middleware/userValidation.middleware.js"
import { getReportingManager } from "../controllers/reporting.controller.js"

const router = express.Router()

router.post("/login" , loginUser)

// Forgot password (no login needed). Limited per IP address so nobody can
// flood inboxes or guess reset links. Separate limits, so asking for links
// doesn't use up the attempts to use one.
const limit = () => rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many attempts. Wait a few minutes and try again.",
})
const forgotLimiter = limit()
const resetLimiter = limit()
router.post("/forgot-password" , forgotLimiter , forgotPassword)
router.post("/reset-password" , resetLimiter , resetPassword)
router.get("/profile" , authMiddleware , getProfile)
router.put("/profile" , authMiddleware , updateProfile)
// Employee views their own reporting manager
router.get(
  "/me/manager",authMiddleware,
  userValidation,
  (req, res, next) => {
    req.params.employeeId = String(req.employee.id);
    return getReportingManager(req, res, next);
  }
);

// Any logged-in user changes their own password
router.put("/password" , authMiddleware , changePassword)

export default router