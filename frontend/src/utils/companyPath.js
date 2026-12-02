// Company pages live under the company's slug: /acme-labs/dashboard/leaves.
export const companyPath = (user, path = "/dashboard") =>
  `/${user.organization.slug}${path}`;

// Where to go after signing in, from a ?next= on the login page (e.g. back to
// a leave email link). Only a page inside the user's own company is allowed,
// so a crafted link can't send someone to another site or company.
export const safeReturnPath = (next, user) => {
  if (typeof next !== "string") return null;
  const prefix = `/${user.organization.slug}/`;
  return next.startsWith(prefix) && !next.startsWith("//") && !next.includes("\\") ? next : null;
};

// The company login page, coming back to `returnTo` after signing in.
export const loginPathWithReturn = (slug, returnTo) =>
  `${slug ? `/${slug}/login` : "/login"}${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ""}`;
