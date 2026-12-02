import { loginPathWithReturn } from "../utils/companyPath";

const API_BASE_URL = "http://localhost:3000/api";

export const apiRequest = async (endpoint, options = {}) => {
  const token = localStorage.getItem("token");

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        ...(options.body && {
          "Content-Type": "application/json",
        }),
        ...(token && {
          Authorization: `Bearer ${token}`,
        }),
        ...options.headers,
      },
    });
  } catch (error) {
    throw new Error(
      "Unable to connect to the server. Check whether the backend is running.",
      { cause: error }
    );
  }

  const contentType = response.headers.get("content-type");
  const data = contentType?.includes("application/json")
    ? await response.json()
    : null;
    
  // Expired or invalid login: clear the saved session and go to the login page.
  // (Not for the login request itself, where 401 just means a wrong password.)
  if (response.status === 401 && endpoint !== "/users/login") {
    // Back to the company's own login page when the session knows it.
    let slug;
    try {
      slug = JSON.parse(localStorage.getItem("user"))?.organization?.slug;
    } catch {
      slug = undefined;
    }

    localStorage.removeItem("token");
    localStorage.removeItem("user");
    // Come back to this page after signing in again (the login form only
    // follows it within the company).
    const here = window.location.pathname + window.location.search;
    window.location.href = loginPathWithReturn(slug, slug && here.startsWith(`/${slug}/`) ? here : null);
    throw new Error("Your session has expired. Please log in again.");
  }

  // Still on a temporary password (e.g. the saved session is from before the
  // admin added this rule): open the "Set your password" page.
  if (response.status === 403 && data?.code === "PASSWORD_CHANGE_REQUIRED") {
    try {
      const user = JSON.parse(localStorage.getItem("user"));
      if (user?.organization?.slug) {
        localStorage.setItem("user", JSON.stringify({ ...user, mustChangePassword: true }));
        if (!window.location.pathname.endsWith("/set-password")) {
          window.location.href = `/${user.organization.slug}/set-password`;
        }
      }
    } catch {
      // No usable saved user: the error below is shown instead.
    }
  }

  if (!response.ok) {
    throw new Error(data?.message || "Something went wrong");
  }

  return data;
};