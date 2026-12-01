import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthCard from "../components/auth/AuthCard";
import ChangePasswordForm from "../components/auth/ChangePassword";
import { companyPath } from "../utils/companyPath";

// /<slug>/set-password
// First sign-in with a password someone else chose (an admin added or
// imported them, or the platform created the company). ProtectedRoute sends
// them here and nothing else opens until they set their own.
export default function SetPasswordPage() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();

  // Already done (or opened by hand): nothing to do here.
  if (!user.mustChangePassword) {
    return <Navigate to={companyPath(user)} replace />;
  }

  const handleDone = () => {
    updateUser({ mustChangePassword: false });
    navigate(companyPath(user), { replace: true });
  };

  const handleSignOut = () => {
    const slug = user.organization.slug;
    logout();
    navigate(`/${slug}/login`, { replace: true });
  };

  return (
    <AuthCard
      slug={user.organization.slug}
      title="Set your own password"
      subtitle={`Welcome, ${user.name}! You signed in with a temporary password. Choose your own to continue.`}
    >
      <ChangePasswordForm onDone={handleDone} onCancel={handleSignOut} cancelLabel="Sign out" />
    </AuthCard>
  );
}
