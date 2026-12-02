import { useCallback, useEffect, useState } from "react";
import Modal from "../../common/Modal";
import { getPlanOverview, requestPlanChange } from "../../../services/planService";
import { formatRupees } from "../../../services/publicService";
import { showToast } from "../../../utils/showToast";

// Plan & billing (company admins). Shows the current plan and seat usage.
// Changing plan is a request: a platform admin approves or rejects it, and
// only one request can wait at a time.

const MAX_MESSAGE = 1000;

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";
const primaryButton =
  "rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";

const STATUS_STYLES = {
  pending: { label: "Waiting", className: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", className: "bg-green-50 text-green-700" },
  rejected: { label: "Not approved", className: "bg-red-50 text-red-700" },
};

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

const seatLimitText = (limit) => (limit === null ? "Unlimited users" : `Up to ${limit} active users`);

function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${style.className}`}>{style.label}</span>
  );
}

function SeatMeter({ seats }) {
  const unlimited = seats.limit === null;
  const percent = unlimited ? 0 : Math.min(100, Math.round((seats.used / seats.limit) * 100));
  const full = !unlimited && seats.used >= seats.limit;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-slate-700">Seats in use</p>
        <p className="text-sm text-slate-500">
          <strong className="text-2xl font-semibold text-slate-900">{seats.used}</strong>
          {unlimited ? " active users" : ` of ${seats.limit}`}
        </p>
      </div>
      {!unlimited && (
        <div
          role="meter"
          aria-label="Seats in use"
          aria-valuemin={0}
          aria-valuemax={seats.limit}
          aria-valuenow={seats.used}
          className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full ${full ? "bg-red-500" : percent >= 80 ? "bg-amber-500" : "bg-blue-600"}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      <p className={`mt-2 text-xs ${full ? "text-red-600" : "text-slate-500"}`}>
        {unlimited
          ? "Your plan has no user limit."
          : full
            ? "All seats are in use. New employees can't be added until you change plan or deactivate someone."
            : `${seats.remaining} ${seats.remaining === 1 ? "seat" : "seats"} left. Seats are active user accounts.`}
      </p>
    </div>
  );
}

function RequestForm({ plans, currentCode, seatsUsed, onSubmit, onCancel, saving }) {
  // A plan smaller than the seats in use can't be chosen (the server refuses it too).
  const options = plans
    .filter((plan) => plan.code !== currentCode)
    .map((plan) => ({
      ...plan,
      tooSmall: plan.max_employees !== null && seatsUsed > plan.max_employees,
    }));
  const [planId, setPlanId] = useState(() => String(options.find((plan) => !plan.tooSmall)?.id ?? ""));
  const [message, setMessage] = useState("");

  const selected = options.find((plan) => String(plan.id) === planId);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (selected && !selected.tooSmall) onSubmit(selected.id, message.trim());
  };

  if (options.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">There are no other plans on offer right now.</p>
        <div className="flex justify-end">
          <button type="button" onClick={onCancel} className={secondaryButton}>Close</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="plan-request-plan" className={labelClass}>Plan</label>
        <select
          id="plan-request-plan"
          value={planId}
          onChange={(event) => setPlanId(event.target.value)}
          disabled={saving}
          className={inputClass}
          required
        >
          {options.map((plan) => (
            <option key={plan.id} value={plan.id} disabled={plan.tooSmall}>
              {plan.name}, {formatRupees(plan.price_monthly)}/month, {seatLimitText(plan.max_employees).toLowerCase()}
              {plan.tooSmall ? " (too small for your team)" : ""}
            </option>
          ))}
        </select>
        {selected?.description && <p className="mt-1 text-xs text-slate-500">{selected.description}</p>}
      </div>

      <div>
        <label htmlFor="plan-request-message" className={labelClass}>
          Message <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="plan-request-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={MAX_MESSAGE}
          rows={4}
          disabled={saving}
          placeholder="Anything we should know, e.g. when you'd like the change."
          className={inputClass}
        />
      </div>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={saving} className={secondaryButton}>Cancel</button>
        <button type="submit" disabled={saving || !selected || selected.tooSmall} className={primaryButton}>
          {saving ? "Sending..." : "Send request"}
        </button>
      </div>
    </form>
  );
}

export default function PlanBilling() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await getPlanOverview());
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load your plan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // load() sets state around a request, which is fine here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const handleRequest = async (planId, message) => {
    setSaving(true);
    setFormError("");
    try {
      const result = await requestPlanChange(planId, message);
      setShowForm(false);
      showToast({ tone: "success", title: "Request sent", text: result.message });
      await load();
    } catch (err) {
      setFormError(err.message || "Failed to send the request.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-500 shadow-sm">
        Loading your plan...
      </div>
    );
  }

  if (!data) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
    );
  }

  const { plan, seats, plans, requests } = data;
  const pending = requests.find((request) => request.status === "pending");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Current plan</p>
            <h2 className="text-2xl font-semibold text-slate-900">{plan?.name ?? "No plan"}</h2>
            {plan?.description && <p className="mt-1 text-sm text-slate-500">{plan.description}</p>}
          </div>
          {plan && (
            <div className="text-right">
              <p className="text-2xl font-semibold text-slate-900">
                {formatRupees(plan.price_monthly)}
                <span className="text-sm font-normal text-slate-500"> / month</span>
              </p>
              <p className="text-xs text-slate-500">or {formatRupees(plan.price_yearly)} / year</p>
            </div>
          )}
        </div>

        <SeatMeter seats={seats} />

        {plan && (
          <div className="border-t border-slate-100 pt-6">
            <h3 className="text-sm font-semibold text-slate-900">What's included</h3>
            <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              <li className="flex gap-2">
                <i className="bi bi-people text-slate-400" aria-hidden="true" />
                {seatLimitText(plan.max_employees)}
              </li>
              {plan.features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <i className="bi bi-check2 text-green-600" aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>
            {!plan.is_active && (
              <p className="mt-3 text-xs text-slate-500">This plan is no longer offered to new companies. You can stay on it.</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">
          <p className="text-sm text-slate-500">
            {pending
              ? `Your request for ${pending.requested_plan.name} is waiting for a decision.`
              : "Need more seats or features? Ask to move to another plan."}
          </p>
          <button
            type="button"
            onClick={() => {
              setFormError("");
              setShowForm(true);
            }}
            disabled={Boolean(pending)}
            className={primaryButton}
          >
            Request upgrade
          </button>
        </div>
      </section>

      {requests.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Your requests</h2>
          <ul className="mt-4 divide-y divide-slate-100">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{request.requested_plan.name}</p>
                  <p className="text-xs text-slate-500">
                    Asked {formatDate(request.created_at)}
                    {request.requester ? ` by ${request.requester.name}` : ""}
                    {request.decided_at ? ` · decided ${formatDate(request.decided_at)}` : ""}
                  </p>
                  {request.message && <p className="mt-1 text-sm text-slate-600">{request.message}</p>}
                  {request.decision_note && (
                    <p className="mt-1 text-sm text-slate-600">
                      <span className="font-medium">Reply:</span> {request.decision_note}
                    </p>
                  )}
                </div>
                <StatusBadge status={request.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal
        open={showForm}
        title="Request upgrade"
        description="The PeopleDesk team reviews requests. Your plan changes once it's approved."
        onClose={() => setShowForm(false)}
        busy={saving}
      >
        {formError && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</p>
        )}
        {showForm && (
          <RequestForm
            plans={plans}
            currentCode={plan?.code}
            seatsUsed={seats.used}
            onSubmit={handleRequest}
            onCancel={() => setShowForm(false)}
            saving={saving}
          />
        )}
      </Modal>
    </div>
  );
}
