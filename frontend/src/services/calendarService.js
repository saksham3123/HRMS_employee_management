import { apiRequest } from "./api";

// Dates are "YYYY-MM-DD" strings both ways.

// Public holidays + this company's events between two dates (max 400 days).
export const getCalendar = (from, to) =>
  apiRequest(`/calendar?from=${from}&to=${to}`);

// Signed-in users manage their own entries; visibility controls broadcasts.
export const createCalendarEvent = (event) =>
  apiRequest("/calendar/events", {
    method: "POST",
    body: JSON.stringify(event),
  });

export const updateCalendarEvent = (id, event) =>
  apiRequest(`/calendar/events/${id}`, {
    method: "PUT",
    body: JSON.stringify(event),
  });

export const deleteCalendarEvent = (id) =>
  apiRequest(`/calendar/events/${id}`, {
    method: "DELETE",
  });
