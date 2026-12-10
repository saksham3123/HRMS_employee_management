import express from "express";
import authMiddleware from "../middleware/auth.middleware.js";
import {
    getCalendar,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
} from "../controllers/calendar.controller.js";

const router = express.Router();

// Signed-in users see company broadcasts and their own private entries.
router.use(authMiddleware);

router.get("/", getCalendar);
router.post("/events", createCalendarEvent);
router.put("/events/:id", updateCalendarEvent);
router.delete("/events/:id", deleteCalendarEvent);

export default router;
