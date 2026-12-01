import express from "express";
import authMiddleware from "../middleware/auth.middleware.js";
import adminMiddleware from "../middleware/admin.middleware.js";
import {
    getCalendar,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
} from "../controllers/calendar.controller.js";

const router = express.Router();

// Everyone signed in can see the calendar; only admins change it.
router.use(authMiddleware);

router.get("/", getCalendar);
router.post("/events", adminMiddleware, createCalendarEvent);
router.put("/events/:id", adminMiddleware, updateCalendarEvent);
router.delete("/events/:id", adminMiddleware, deleteCalendarEvent);

export default router;
