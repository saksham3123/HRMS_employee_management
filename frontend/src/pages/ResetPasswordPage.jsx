import { showSuccessAlert } from "../utils/showSuccessAlert";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AuthCard from "../components/auth/AuthCard";
import { resetPassword } from "../services/authService";

// /<slug>/reset-password?token=...  (the link in the reset email)
// Same password rules as the server and the change-password form.
export default function ResetPasswordPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const loginPath = slug ? `/${slug}/login` : "/login";
  const forgotPath = slug ? `/${slug}/forgot-password` : "/forgot-password";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState("");
  const [linkProblem, setLinkProblem] = useState(!token);
  const [done, setDone] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError("New password is too long (max 72 characters).");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The two passwords don't match.");
      return;
    }

    setLoading(true);
    try {
      const data = await resetPassword(token, newPassword);
      const message = data?.message || "Password reset. You can now sign in.";
      setDone(message);
      void showSuccessAlert("Password changed", message);
    } catch (err) {
      // Used, expired or made-up link: there's nothing to retry on this page.
      if (/link/i.test(err.message || "")) setLinkProblem(true);
      else setError(err.message || "Couldn't reset the password. Try again.");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <AuthCard slug={slug} title="Password changed">
        <p role="status" className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          {done} You've been signed out on your other devices.
        </p>
        <Link
          to={loginPath}
          replace
          className="mt-6 block w-full rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700"
        >
          Sign in
        </Link>
      </AuthCard>
    );
  }

  if (linkProblem) {
    return (
      <AuthCard slug={slug} title="This link doesn't work">
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm leading-relaxed text-red-700">
          {token
            ? "This reset link has expired or has already been used. Links work once, for 30 minutes."
            : "This link is incomplete. Open the link from the email again, or ask for a new one."}
        </p>
        <Link
          to={forgotPath}
          replace
          className="mt-6 block w-full rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700"
        >
          Send me a new link
        </Link>
        <p className="mt-6 text-center text-sm">
          <Link to={loginPath} className="font-semibold text-blue-600 hover:underline">
            Back to sign in
          </Link>
        </p>
      </AuthCard>
    );
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  return (
    <AuthCard slug={slug} title="Choose a new password" subtitle="At least 8 characters.">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="new-password" className="mb-1 block text-sm font-medium text-gray-700">
            New password
          </label>
          <input
            id="new-password"
            type={showPasswords ? "text" : "password"}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            autoFocus
            required
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="confirm-password" className="mb-1 block text-sm font-medium text-gray-700">
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type={showPasswords ? "text" : "password"}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            required
            className={inputClass}
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={showPasswords}
            onChange={(e) => setShowPasswords(e.target.checked)}
          />
          Show passwords
        </label>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Saving..." : "Save new password"}
        </button>
      </form>
    </AuthCard>
  );
}