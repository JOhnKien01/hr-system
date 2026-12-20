import { Navigate, Outlet } from "react-router-dom";

import { useAccount } from "../context/account";

// Admin-only gate for routes that must not be shown to non-admins. It reads
// the live account from AccountContext, which reloads /auth/me on sign-in and
// on live permission or role changes, so a demoted admin is redirected without
// a page reload. The session itself is already verified by ProtectedRoute.
export default function AdminRoute() {
  const { account, loading } = useAccount();

  if (loading && !account) return null;
  if (!account?.email) return <Navigate to="/" replace />;
  if (account.role !== "admin") return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
