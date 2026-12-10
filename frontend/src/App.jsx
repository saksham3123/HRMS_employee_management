import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import EmployeeProfile from "./pages/EmployeeProfile";
import LoginPage from "./pages/LoginPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import SetPasswordPage from "./pages/SetPasswordPage";
import LeaveActionPage from "./pages/LeaveActionPage";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import PlatformLoginPage from "./pages/platform/PlatformLoginPage";
import PlatformProtectedRoute from "./components/platform/PlatformProtectedRoute";
import LandingPage from "./pages/landing/LandingPage";
import GetStartedPage from "./pages/landing/GetStartedPage";
import { companyPath } from "./utils/companyPath";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const PlatformDashboard = lazy(() => import("./pages/platform/PlatformDashboard"));

// Logged-in company users go straight to their dashboard; everyone else
// sees the public landing page.
function Home() {
  const { user } = useAuth();
  return user ? <Navigate to={companyPath(user)} replace /> : <LandingPage />;
}

function HomeRedirect() {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={companyPath(user)} replace />;
}

// Old links without the company (/dashboard/leaves, /user/profile) open the
// same page under the user's company.
function LegacyRedirect() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const path = pathname.startsWith("/user/profile") ? "/profile" : pathname;
  return <Navigate to={companyPath(user, path) + search} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Forgot password (no login needed). The emailed link uses the
            company's address: /<slug>/reset-password?token=... */}
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* PeopleDesk platform (super admin) area: separate login and session */}
        <Route path="/platform/login" element={<PlatformLoginPage />} />
        <Route element={<PlatformProtectedRoute />}>
          <Route path="/platform/:section?" element={
            <Suspense fallback={<p role="status">Loading dashboard…</p>}>
              <PlatformDashboard />
            </Suspense>
          } />
        </Route>

        <Route path="/" element={<Home />} />
        <Route path="/get-started/:planCode" element={<GetStartedPage />} />

        <Route path="/dashboard/:module?" element={<LegacyRedirect />} />
        <Route path="/user/profile" element={<LegacyRedirect />} />

        {/* Company pages: /<company slug>/... */}
        <Route path="/:slug/login" element={<LoginPage />} />
        <Route path="/:slug/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/:slug/reset-password" element={<ResetPasswordPage />} />
        {/* Approve/Reject links from leave emails (asks for sign-in itself) */}
        <Route path="/:slug/leave-action" element={<LeaveActionPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/:slug/dashboard/:module?" element={
            <Suspense fallback={<p role="status">Loading dashboard…</p>}>
              <Dashboard />
            </Suspense>
          } />
          {/* First sign-in with a temporary password (see ProtectedRoute) */}
          <Route path="/:slug/set-password" element={<SetPasswordPage />} />
        </Route>

        {/* Self-service pages: everyone except admins (see dashboardModules.js) */}
        <Route element={<ProtectedRoute deniedRoles={["admin"]} />}>
          <Route path="/:slug/profile" element={<EmployeeProfile />} />
        </Route>

        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
