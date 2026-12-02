import { apiRequest } from "./api";

// Approve/Reject links from leave emails (no login: the link is the proof).
// The token goes in the body, not the URL, so it stays out of server logs.

// The request the link is for, and whether this person can still decide.
export const viewLeaveAction = (token) =>
  apiRequest("/leave-actions/view", {
    method: "POST",
    body: JSON.stringify({ token }),
  });

// decision: "approved" | "rejected"; comment is optional.
export const decideLeaveAction = (token, decision, comment) =>
  apiRequest("/leave-actions/decide", {
    method: "POST",
    body: JSON.stringify({ token, decision, comment }),
  });
