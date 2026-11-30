import { apiRequest } from "./api";

// Company email (SMTP) settings: admin only. The password is never returned;
// `has_password` says whether one is saved.

export const getSmtpSettings = () => apiRequest("/admin/smtp");

// Leave `password` empty to keep the saved one.
export const saveSmtpSettings = (settings) =>
  apiRequest("/admin/smtp", {
    method: "PUT",
    body: JSON.stringify(settings),
  });

// Sends a test email with the saved settings (to = optional address).
export const testSmtpSettings = (to) =>
  apiRequest("/admin/smtp/test", {
    method: "POST",
    body: JSON.stringify(to ? { to } : {}),
  });

export const deleteSmtpSettings = () =>
  apiRequest("/admin/smtp", { method: "DELETE" });