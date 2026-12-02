import { useCallback, useEffect, useState } from "react";
import Modal from "../common/Modal";
import { decideUpgradeRequest, listUpgradeRequests } from "../../services/platformService";
import { formatDate } from "./PlatformOverview";

// Plan change requests from company admins. Approving moves the company to
// the requested plan; rejecting leaves it where it is. Either way the
// company admin gets an email (through the company's own SMTP, if set up).

const FILTERS = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "", label: "All" },
];

const STATUS_STYLES = {
  pending: { label: "Waiting", className: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", className: "bg-green-50 text-green-700" },
  rejected: { label: "Rejected", className: "bg-red-50 text-red-700" },
};

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";

const seatsText = (limit) => (limit === null ? "unlimited" : limit);

function DecisionForm({ request, decision, onSubmit, onCancel, saving }) {
  const [note, setNote] = useState("");
  const approving = decision === "approved";
  // Approving a plan smaller than the seats in use leaves the company over its limit.
  const limit = request.requested_plan.max_employees;
  const overLimit = approving && limit !== null && request.organization.active_users > limit;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(note.trim());
      }}
      className="space-y-4"
    >
      <p className="text-sm text-slate-600">
        {approving
          ? `${request.organization.name} moves from ${request.organization.plan_ref.name} to ${request.requested_plan.name} straight away.`
          : `${request.organization.name} stays on ${request.organization.plan_ref.name}.`}
      </p>

      {overLimit && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
          They have {request.organization.active_users} active users and {request.requested_plan.name} allows {limit}.
          They won't be able to add anyone until they're under the limit.
        </p>
      )}

      <div>
        <label htmlFor="upgrade-decision-note" className="mb-1 block text-sm font-medium text-slate-700">
          Note to the company <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="upgrade-decision-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={1000}
          rows={3}
          disabled={saving}
          className={inputClass}
          placeholder={approving ? "e.g. Billing starts from your next invoice." : "e.g. Let's talk about this on a call first."}
        />
        <p className="mt-1 text-xs text-slate-500">Shown on their Plan & billing page and in the email.</p>
      </div>

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className={`rounded-lg px-4 py-2 font-semibold text-white disabled:opacity-60 ${
            approving ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"
          }`}
        >
          {saving ? "Saving..." : approving ? "Approve and change plan" : "Reject request"}
        </button>
      </div>
    </form>
  );
}

// onChanged(): a plan changed, so the company list and overview reload too.
export default function UpgradeRequests({ onChanged }) {
  const [filter, setFilter] = useState("pending");
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  // { request, decision: "approved" | "rejected" } while the dialog is open
  const [deciding, setDeciding] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(await listUpgradeRequests(filter));
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    // load() sets state around a request, which is fine here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const handleDecide = async (note) => {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const result = await decideUpgradeRequest(deciding.request.id, deciding.decision, note);
      setSuccess(result.message);
      setDeciding(null);
      await load();
      if (deciding.decision === "approved") onChanged?.();
    } catch (err) {
      setError(err.message || "Failed to save the decision.");
      setDeciding(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="dashq-page-heading">
        <div>
          <h1>Upgrade requests</h1>
          <p>Plan changes asked for by company admins.</p>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      )}
      {success && (
        <p role="status" className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">{success}</p>
      )}

      <section className="dashq-content-panel">
        <div className="dashq-panel-heading">
          <div>
            <h2>Requests</h2>
            <p>{loading ? "Loading..." : `${requests.length} shown`}</p>
          </div>
          <div role="group" aria-label="Show requests" className="flex flex-wrap gap-2">
            {FILTERS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setFilter(option.key)}
                aria-pressed={filter === option.key}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                  filter === option.key
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-slate-500">Loading requests...</p>
        ) : requests.length === 0 ? (
          <p className="py-10 text-center text-slate-500">
            {filter === "pending" ? "No requests waiting." : "No requests here."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {requests.map((request) => {
              const style = STATUS_STYLES[request.status];
              return (
                <li key={request.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{request.organization.name}</p>
                      <span className="text-xs text-slate-500">{request.organization.slug}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${style.className}`}>{style.label}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">
                      {request.organization.plan_ref.name} → <strong>{request.requested_plan.name}</strong>
                      <span className="text-slate-500">
                        {" "}· {request.organization.active_users} active users, new limit {seatsText(request.requested_plan.max_employees)}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Asked {formatDate(request.created_at)}
                      {request.requester ? ` by ${request.requester.name} (${request.requester.email})` : ""}
                      {request.decided_at
                        ? ` · decided ${formatDate(request.decided_at)}${request.decider ? ` by ${request.decider.name}` : ""}`
                        : ""}
                    </p>
                    {request.message && (
                      <p className="mt-2 text-sm text-slate-600">
                        <span className="font-medium">Message:</span> {request.message}
                      </p>
                    )}
                    {request.decision_note && (
                      <p className="mt-1 text-sm text-slate-600">
                        <span className="font-medium">Note:</span> {request.decision_note}
                      </p>
                    )}
                  </div>

                  {request.status === "pending" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDeciding({ request, decision: "rejected" })}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeciding({ request, decision: "approved" })}
                        className="rounded-lg border border-green-200 px-3 py-2 text-sm font-medium text-green-700 hover:bg-green-50"
                      >
                        Approve
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal
        open={Boolean(deciding)}
        title={
          deciding
            ? `${deciding.decision === "approved" ? "Approve" : "Reject"} ${deciding.request.requested_plan.name} for ${deciding.request.organization.name}?`
            : ""
        }
        onClose={() => setDeciding(null)}
        busy={saving}
      >
        {deciding && (
          <DecisionForm
            key={`${deciding.request.id}-${deciding.decision}`}
            request={deciding.request}
            decision={deciding.decision}
            onSubmit={handleDecide}
            onCancel={() => setDeciding(null)}
            saving={saving}
          />
        )}
      </Modal>
    </>
  );
}
