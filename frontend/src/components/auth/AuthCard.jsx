import { useEffect, useState } from "react";
import { getPublicOrganization } from "../../services/publicService";

// The centred card used by the forgot-password and reset-password pages,
// with the company's name on top when the page is under /<slug>/...
// (same look as LoginPage).
export default function AuthCard({ slug, title, subtitle, children }) {
  // { slug, organization }: tagged with its slug so a result never shows
  // under a different company's address.
  const [lookup, setLookup] = useState(null);
  const company = slug && lookup?.slug === slug ? lookup.organization : null;

  useEffect(() => {
    if (!slug) return undefined;

    let ignore = false;

    getPublicOrganization(slug)
      .then((organization) => {
        if (!ignore) setLookup({ slug, organization });
      })
      // Couldn't reach the server: keep the general header.
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, [slug]);

  return (
    <div className="pd-auth flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl sm:p-10">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold text-white">
            {(company?.name ?? "A").slice(0, 1).toUpperCase()}
          </div>

          <p className="text-sm font-medium text-slate-500">
            {company?.name ?? "PeopleDesk"}
          </p>

          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>

          {subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}
        </div>

        {children}
      </div>
    </div>
  );
}