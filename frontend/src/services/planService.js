import { apiRequest } from "./api";

// Plan & billing: company admins only. Plan changes are requests that a
// platform admin approves or rejects.

// { plan, seats: { plan, limit, used, remaining }, plans, requests }
// limit/remaining are null for unlimited plans.
export const getPlanOverview = () => apiRequest("/admin/plan");

export const requestPlanChange = (planId, message) =>
  apiRequest("/admin/plan/upgrade-requests", {
    method: "POST",
    body: JSON.stringify({ planId, message }),
  });
