import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAnnouncements } from "../../services/announcementService";
import { companyPath } from "../../utils/companyPath";

export default function AnnouncementOverview({ user }) {
  const [state, setState] = useState({ loading: true, error: "", announcements: [] });
  const load = useCallback(async () => {
    try {
      const data = await getAnnouncements();
      setState({ loading: false, error: "", announcements: data.announcements ?? [] });
    } catch (error) {
      setState({ loading: false, error: error.message || "Couldn't load announcements.", announcements: [] });
    }
  }, []);

  useEffect(() => {
    // load updates state only after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <section className="dashq-content-panel dashq-overview-panel" aria-label="Company announcements">
      <div className="dashq-overview-panel-heading">
        <h2>Announcements</h2>
        <Link to={companyPath(user, "/dashboard/calendar")} className="dashq-text-link">
          Open calendar <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
      </div>
      {state.loading ? (
        <p className="dashq-overview-muted">Loading announcements…</p>
      ) : state.error ? (
        <div role="alert" className="dashq-overview-error">
          <p>{state.error}</p>
          <button type="button" className="dashq-text-link" onClick={load}>Try again</button>
        </div>
      ) : state.announcements.length === 0 ? (
        <p className="dashq-overview-muted">No announcements yet.</p>
      ) : (
        <ul className="dashq-overview-list">
          {state.announcements.slice(0, 3).map((item) => (
            <li key={item.id} className="items-start">
              <span className="dashq-overview-name">{item.title}</span>
              <span className="min-w-0 text-right">
                <span className="block whitespace-pre-line">{item.body}</span>
                <span className="mt-1 block text-xs opacity-75">
                  {item.author_name} · {new Date(item.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
