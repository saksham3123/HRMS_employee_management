import { showSuccessAlert } from "../utils/showSuccessAlert";
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AuthCard from "../components/auth/AuthCard";
import { useAuth } from "../context/AuthContext";
import { decideLeaveAction, viewLeaveAction } from "../services/leaveActionService";
import { companyPath, loginPathWithReturn } from "../utils/companyPath";

// /<slug>/leave-action?token=...&decision=approved|rejected
// Opened from the Approve/Reject buttons in a leave request email. The person
// signs in first (and comes back here); the backend only accepts the link
// from the account it was emailed to. Opening the page decides nothing:
// email scanners open links by themselves, so the decision is only saved
// when the person presses Confirm here.

const STEP_LABEL = { hr: "HR", manager: "Manager" };

const STATUS_STYLE = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-700",
  not_required: "bg-slate-100 text-slate-500",
};

const STATUS_TEXT = {
  pending: "Waiting",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  not_required: "Not needed",
};

function StatusChip({ status }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? STATUS_STYLE.pending}`}>
      {STATUS_TEXT[status] ?? status}
    </span>
  );
}

export default function LeaveActionPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const token = searchParams.get("token") ?? "";
  // Only used once signed in (see the redirect below).
  const leavePath = user ? companyPath(user, "/dashboard/leaves") : "/login";

  // The button they clicked in the email; they can still change their mind.
  const [decision, setDecision] = useState(
    searchParams.get("decision") === "rejected" ? "rejected" : "approved"
  );
  const [details, setDetails] = useState(null);
  const [loadError, setLoadError] = useState(token ? "" : "This link is incomplete. Open it from the email again.");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!token || !user) return undefined;
    let ignore = false;

    viewLeaveAction(token)
      .then((data) => {
        if (!ignore) setDetails(data);
      })
      .catch((error) => {
        if (!ignore) setLoadError(error.message || "Couldn't open this request.");
      });

    return () => {
      ignore = true;
    };
  }, [token, user]);

  // Someone else is signed in (or the link went to another account): sign
  // out and back in as the right person, returning to this link.
  const handleSwitchAccount = () => {
    logout();
    navigate(loginPathWithReturn(slug, pathname + search), { replace: true });
  };

  const handleConfirm = async () => {
    setSaveError("");
    setSaving(true);
    try {
      const data = await decideLeaveAction(token, decision, comment.trim());
      setResult(data);
      void showSuccessAlert("Leave decision saved", data.message);
    } catch (error) {
      setSaveError(error.message || "Couldn't save your decision. Try again.");
    } finally {
      setSaving(false);
    }
  };

  // Not signed in: sign in first, then come straight back here.
  if (!user) {
    return <Navigate to={loginPathWithReturn(slug, pathname + search)} replace />;
  }

  // ---- link doesn't work at all ----
  if (loadError) {
    return (
      <AuthCard slug={slug} title="This link doesn't work">
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm leading-relaxed text-red-700">
          {loadError}
        </p>
        <Link
          to={leavePath}
          className="mt-6 block w-full rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700"
        >
          Review it on your dashboard
        </Link>
        <button
          type="button"
          onClick={handleSwitchAccount}
          className="mt-3 block w-full rounded-lg border border-slate-300 px-4 py-3 text-center font-semibold text-slate-700 hover:bg-slate-50"
        >
          Not {user.name}? Sign in as someone else
        </button>
      </AuthCard>
    );
  }

  if (!details) {
    return (
      <AuthCard slug={slug} title="Leave request">
        <p className="text-center text-sm text-slate-500">Loading…</p>
      </AuthCard>
    );
  }

  const { request, approver } = details;

  // ---- decision saved ----
  if (result) {
    const final = result.status !== "pending";
    return (
      <AuthCard slug={slug} title={final ? `Leave ${result.status}` : "Decision saved"}>
        <p role="status" className="rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          {result.message}{" "}
          {final
            ? `${request.employee_name} will get an email.`
            : "The leave is approved once the other approver agrees too."}
        </p>
        <Link
          to={leavePath}
          className="mt-6 block w-full rounded-lg border border-slate-300 px-4 py-3 text-center font-semibold text-slate-700 hover:bg-slate-50"
        >
          Go to PeopleDesk
        </Link>
      </AuthCard>
    );
  }

  const isApprove = decision === "approved";

  return (
    <AuthCard
      slug={slug}
      title="Leave request"
      subtitle={`Hi ${approver.name}, you're giving the ${STEP_LABEL[approver.step]} decision.`}
    >
      {/* What they're deciding on */}
      <dl className="space-y-3 rounded-lg border border-slate-200 p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Employee</dt>
          <dd className="text-right font-medium text-slate-900">{request.employee_name}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Type</dt>
          <dd className="text-right text-slate-900">{request.leave_type}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Dates</dt>
          <dd className="text-right text-slate-900">
            {request.dates} <span className="text-slate-500">({request.days})</span>
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Reason</dt>
          <dd className="mt-1 whitespace-pre-line text-slate-900">{request.reason}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <span className="text-slate-500">Manager</span>
          <StatusChip status={request.manager_status} />
          <span className="text-slate-500">HR</span>
          <StatusChip status={request.hr_status} />
        </div>
      </dl>

      {!details.can_decide ? (
        <>
          <p role="status" className="mt-5 rounded-lg bg-slate-100 p-4 text-sm leading-relaxed text-slate-700">
            {details.notice}
          </p>
          <Link
            to={leavePath}
            className="mt-6 block w-full rounded-lg border border-slate-300 px-4 py-3 text-center font-semibold text-slate-700 hover:bg-slate-50"
          >
            Go to PeopleDesk
          </Link>
        </>
      ) : (
        <div className="mt-5 space-y-4">
          {/* Approve / Reject switch: starts on the button they clicked in the email */}
          <div role="radiogroup" aria-label="Your decision" className="grid grid-cols-2 gap-2">
            {[
              ["approved", "Approve", "border-green-600 bg-green-50 text-green-700"],
              ["rejected", "Reject", "border-red-600 bg-red-50 text-red-700"],
            ].map(([value, label, activeClass]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={decision === value}
                onClick={() => setDecision(value)}
                className={`rounded-lg border-2 px-4 py-2.5 text-sm font-semibold transition ${
                  decision === value ? activeClass : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="leave-comment" className="mb-1 block text-sm font-medium text-slate-700">
              Comment for {request.employee_name} (optional)
            </label>
            <textarea
              id="leave-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder={isApprove ? "e.g. Enjoy your time off!" : "e.g. We need you for the release that week."}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {saveError && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {saveError}
            </p>
          )}

          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className={`w-full rounded-lg px-4 py-3 font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
              isApprove ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"
            }`}
          >
            {saving ? "Saving…" : isApprove ? "Confirm approve" : "Confirm reject"}
          </button>

          <p className="text-center text-xs text-slate-500">
            The leave is approved only when both HR and the manager approve.
          </p>
        </div>
      )}
    </AuthCard>
  );
}
