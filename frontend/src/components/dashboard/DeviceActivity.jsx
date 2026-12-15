import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import { showToast } from "../../utils/showToast";

const labels = { active: "Active", idle: "Idle", locked: "Idle · locked", unknown: "Status unavailable" };
const button = "rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 disabled:opacity-60";

export default function DeviceActivity() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [label, setLabel] = useState("");
  const [pairing, setPairing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer;
    async function refresh() {
      try {
        const result = await apiRequest("/activity/devices");
        if (!stopped) {
          setData(result);
          setError("");
        }
      } catch (err) {
        if (!stopped) setError(err.message);
      } finally {
        if (!stopped) timer = setTimeout(refresh, 3000);
      }
    }
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [revision]);

  useEffect(() => {
    if (!pairing) return;
    const timer = setTimeout(() => setPairing(null), Math.max(0, new Date(pairing.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [pairing]);

  async function issueCode(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      setPairing(await apiRequest("/activity/devices", { method: "POST", body: JSON.stringify({ label }) }));
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function unlink(id) {
    setActionError("");
    setBusy(true);
    try {
      await apiRequest(`/activity/devices/${id}`, { method: "DELETE" });
      setRevision((previous) => previous + 1);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="dashq-content-panel space-y-3" aria-labelledby="activity-pair">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="activity-pair">Link your laptop</h2>
          <a
            className="dashq-profile-button is-primary dashq-activity-download inline-flex items-center whitespace-nowrap"
            href="https://github.com/saksham3123/HRMS_employee_management/releases/download/activity-companion-v1.0.0/PeopleDesk.Activity-1.0.0.Setup.exe"
          >
            Download for Windows
          </a>
        </div>
        <p className="text-sm text-slate-600">Generate and copy a code, then choose <strong>Pair with PeopleDesk</strong> from the Windows tray menu. Check or paste the code and select <strong>Pair laptop</strong>. Codes expire after 10 minutes.</p>
        <p className="text-sm text-slate-600">A linked laptop reports activity while the companion is running. It only shares a status based on recent keyboard or mouse input.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={issueCode}>
          <label className="grid gap-1 text-sm font-medium">
            Device name
            <input className="rounded-lg border border-slate-300 px-3 py-2" required maxLength={80} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Work laptop" />
          </label>
          <button className={button} type="submit" disabled={busy || !label.trim()}>Generate pairing code</button>
        </form>
        {pairing && <div className="flex flex-wrap gap-2">
          <input aria-label="One-time pairing code" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" value={pairing.code} readOnly onFocus={(event) => event.target.select()} />
          <button className={button} type="button" onClick={async () => {
            try {
              await navigator.clipboard.writeText(pairing.code);
            } catch {
              setActionError("Select the code and copy it manually.");
              return;
            }
            setActionError("");
            showToast({ title: "Code copied" });
          }}>Copy code</button>
        </div>}
        {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      </section>
      <section className="dashq-content-panel" aria-labelledby="activity-devices">
        <h2 id="activity-devices">Linked devices</h2>
        {error ? <p role="alert" className="text-red-700">{error}</p> : !data ? <p role="status">Loading devices…</p> : !data.devices.length ? <p className="text-slate-600">No devices linked yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200"><th scope="col" className="p-3">Employee / Device</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Last reported</th><th scope="col" className="p-3">Actions</th></tr></thead>
              <tbody>{data.devices.map((device) => (
                <tr key={device.id} className="border-b border-slate-200">
                  <td className="p-3"><strong>{device.employee}</strong><br />{device.label}</td>
                  <td className="p-3">{labels[device.status] ?? labels.unknown}</td>
                  <td className="p-3">{device.lastSeen ? new Date(device.lastSeen).toLocaleString("en-IN") : "Awaiting first report"}</td>
                  <td className="p-3">{device.own && <button className={button} disabled={busy} onClick={() => unlink(device.id)} type="button">Unlink</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
