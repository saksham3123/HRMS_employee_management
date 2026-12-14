import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../services/api";
import { companyPath } from "../../utils/companyPath";

export default function ActivityStatus({ user }) {
  const [status, setStatus] = useState("Unavailable");

  useEffect(() => {
    let stopped = false;
    let timer;
    async function refresh() {
      try {
        const { devices } = await apiRequest("/activity/devices?scope=mine");
        if (stopped) return;
        const mine = devices.filter(device => device.own);
        if (mine.some(device => device.status === "active")) setStatus("Active");
        else if (mine.some(device => ["idle", "locked"].includes(device.status))) setStatus("Idle");
        else setStatus(mine.length ? "Unavailable" : "Unlinked");
      } catch {
        if (!stopped) setStatus("Unavailable");
      } finally {
        if (!stopped) timer = setTimeout(refresh, 3000);
      }
    }
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const color = { Active: "#22c55e", Idle: "#ef4444" }[status] ?? "#94a3b8";
  return (
    <Link to={companyPath(user, "/dashboard/deviceActivity")}
      className="dashq-text-link" title={`Device activity: ${status}`}
      aria-label={`Device activity: ${status}`}>
      <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", backgroundColor: color, flexShrink: 0 }} />
      <span className="hidden sm:inline">{status}</span>
    </Link>
  );
}
