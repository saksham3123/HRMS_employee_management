import { showSuccessAlert } from "../utils/showSuccessAlert";
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import AuthCard from "../components/auth/AuthCard";
import { requestPasswordReset } from "../services/authService";

// /forgot-password or /<slug>/forgot-password
// Asks for an email and the server emails a reset link. The server gives the
// same answer whether or not the email has an account, so this page does too.
export default function ForgotPasswordPage() {
  const { slug } = useParams();
  const location = useLocation();
  const loginPath = slug ? `/${slug}/login` : "/login";

  // The login form passes what was already typed, so it isn't typed twice.
  const [email, setEmail] = useState(location.state?.email ?? "");
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await requestPasswordReset(email.trim(), slug);
      const message = data?.message || "If an account exists for that email, a reset link has been sent to it.";
      setSentMessage(message);
      void showSuccessAlert("Check your email", message);
    } catch (err) {
      setError(err.message || "Couldn't send the reset link. Try again.");
    } finally {
      setLoading(false);
    }
  };

  if (sentMessage) {
    return (
      <AuthCard slug={slug} title="Check your email">
        <div role="status" className="rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          <p>{sentMessage}</p>
          <p className="mt-2">
            The link works for 30 minutes. If nothing arrives in a few minutes, check your spam
            folder, or ask your HR team (your company may not have email set up yet).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSentMessage("")}
          className="mt-6 w-full rounded-lg border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"
        >
          Use a different email
        </button>

        <p className="mt-6 text-center text-sm">
          <Link to={loginPath} className="font-semibold text-blue-600 hover:underline">
            Back to sign in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      slug={slug}
      title="Forgot your password?"
      subtitle="Enter your work email and we'll send you a link to choose a new one."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium text-gray-700">
            Email address
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            autoFocus
            required
            className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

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
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm">
        <Link to={loginPath} className="font-semibold text-blue-600 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}