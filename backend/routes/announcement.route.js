import express from "express";
import authMiddleware from "../middleware/auth.middleware.js";
import { createAnnouncement, getAnnouncements } from "../controllers/announcement.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.get("/", getAnnouncements);
router.post("/", createAnnouncement);

export default router;
