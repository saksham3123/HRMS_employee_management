import { apiRequest } from "./api";

export const getAnnouncements = () => apiRequest("/announcements");

export const createAnnouncement = (announcement) =>
  apiRequest("/announcements", {
    method: "POST",
    body: JSON.stringify(announcement),
  });
