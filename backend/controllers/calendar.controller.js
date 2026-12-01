import prisma from "../config/prisma.js";

// Dates travel as plain "YYYY-MM-DD" strings (no time, no timezone), so a
// holiday on 15 Aug is 15 Aug for everyone. The database columns are DATE.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// Longest range one request may ask for, and longest single event.
const MAX_RANGE_DAYS = 400;
const MAX_EVENT_DAYS = 366;

// "2026-08-15" -> Date at UTC midnight, or null if it isn't a real date
// (e.g. "2026-02-30").
const parseDate = (value) => {
    if (typeof value !== "string" || !DATE_RE.test(value)) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};

const toDateString = (date) => date.toISOString().slice(0, 10);

const daysBetween = (from, to) => Math.round((to - from) / DAY_MS);

const formatEvent = (event) => ({
    id: event.id,
    title: event.title,
    description: event.description,
    start_date: toDateString(event.start_date),
    end_date: toDateString(event.end_date),
    is_holiday: event.is_holiday,
    created_by_name: event.creator?.name ?? null,
});

const EVENT_SELECT = {
    id: true,
    title: true,
    description: true,
    start_date: true,
    end_date: true,
    is_holiday: true,
    creator: { select: { name: true } },
};

// Checks the body of a create or update. Returns { data } or { error }.
const readEventBody = (body) => {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const description =
        typeof body?.description === "string" && body.description.trim() ? body.description.trim() : null;
    const start = parseDate(body?.start_date);
    // No end date = a one-day entry.
    const end = body?.end_date ? parseDate(body.end_date) : start;

    if (!title) return { error: "Give the event a title" };
    if (title.length > 150) return { error: "Title is too long (max 150 characters)" };
    if (description && description.length > 1000) {
        return { error: "Description is too long (max 1000 characters)" };
    }
    if (!start) return { error: "Choose a valid start date" };
    if (!end) return { error: "Choose a valid end date" };
    if (end < start) return { error: "The end date can't be before the start date" };
    if (daysBetween(start, end) + 1 > MAX_EVENT_DAYS) {
        return { error: "An event can't be longer than a year" };
    }
    if (body?.is_holiday !== undefined && typeof body.is_holiday !== "boolean") {
        return { error: "is_holiday must be true or false" };
    }

    return {
        data: {
            title,
            description,
            start_date: start,
            end_date: end,
            is_holiday: body?.is_holiday ?? false,
        },
    };
};

const readEventId = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
};

// GET /api/calendar?from=2026-11-01&to=2026-12-31   (everyone in the company)
// Public holidays plus this company's events that overlap the range.
export const getCalendar = async (req, res) => {
    try {
        const from = parseDate(req.query.from);
        const to = parseDate(req.query.to);

        if (!from || !to) {
            return res.status(400).json({ message: "from and to must be dates like 2026-11-01" });
        }
        if (to < from) {
            return res.status(400).json({ message: "to can't be before from" });
        }
        if (daysBetween(from, to) > MAX_RANGE_DAYS) {
            return res.status(400).json({ message: `Ask for at most ${MAX_RANGE_DAYS} days at a time` });
        }

        const [holidays, events] = await Promise.all([
            prisma.public_holidays.findMany({
                where: { date: { gte: from, lte: to } },
                orderBy: [{ date: "asc" }, { name: "asc" }],
                select: { id: true, date: true, name: true },
            }),
            // req.db only sees this company's rows. An event overlaps the
            // range if it starts before the range ends and ends after it starts.
            req.db.calendar_events.findMany({
                where: { start_date: { lte: to }, end_date: { gte: from } },
                orderBy: [{ start_date: "asc" }, { id: "asc" }],
                select: EVENT_SELECT,
            }),
        ]);

        return res.status(200).json({
            holidays: holidays.map((h) => ({ id: h.id, date: toDateString(h.date), name: h.name })),
            events: events.map(formatEvent),
        });
    } catch (error) {
        console.error("Get calendar error:", error);
        return res.status(500).json({ message: "Couldn't load the calendar" });
    }
};

// POST /api/calendar/events   (admin)
export const createCalendarEvent = async (req, res) => {
    try {
        const { data, error } = readEventBody(req.body);
        if (error) return res.status(400).json({ message: error });

        const event = await req.db.calendar_events.create({
            data: { ...data, created_by: req.user.userId },
            select: EVENT_SELECT,
        });

        return res.status(201).json({ message: "Event added", event: formatEvent(event) });
    } catch (error) {
        console.error("Create calendar event error:", error);
        return res.status(500).json({ message: "Couldn't add the event" });
    }
};

// PUT /api/calendar/events/:id   (admin)
export const updateCalendarEvent = async (req, res) => {
    try {
        const id = readEventId(req);
        if (!id) return res.status(404).json({ message: "Event not found" });

        const { data, error } = readEventBody(req.body);
        if (error) return res.status(400).json({ message: error });

        // updateMany through req.db: matches nothing (count 0) if the id
        // belongs to another company, instead of changing it.
        const result = await req.db.calendar_events.updateMany({
            where: { id },
            data: { ...data, updated_at: new Date() },
        });
        if (result.count === 0) return res.status(404).json({ message: "Event not found" });

        const event = await req.db.calendar_events.findFirst({ where: { id }, select: EVENT_SELECT });
        return res.status(200).json({ message: "Event updated", event: formatEvent(event) });
    } catch (error) {
        console.error("Update calendar event error:", error);
        return res.status(500).json({ message: "Couldn't update the event" });
    }
};

// DELETE /api/calendar/events/:id   (admin)
export const deleteCalendarEvent = async (req, res) => {
    try {
        const id = readEventId(req);
        if (!id) return res.status(404).json({ message: "Event not found" });

        const result = await req.db.calendar_events.deleteMany({ where: { id } });
        if (result.count === 0) return res.status(404).json({ message: "Event not found" });

        return res.status(200).json({ message: "Event deleted" });
    } catch (error) {
        console.error("Delete calendar event error:", error);
        return res.status(500).json({ message: "Couldn't delete the event" });
    }
};
