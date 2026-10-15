import { Navigate, Outlet } from "react-router-dom";
import { useAccount } from "../context/account";

export default function PublicRoute() {
  const { user, loading } = useAccount();

  if (loading) return null;
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
