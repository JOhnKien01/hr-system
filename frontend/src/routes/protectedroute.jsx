import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAccount } from "../context/account";

export default function ProtectedRoute() {
  const location = useLocation();
  const { user, loading } = useAccount();

  if (loading) return null;
  if (!user) {
    return (
      <Navigate
        to="/"
        state={{ from: location }}
        replace
      />
    );
  }

  return <Outlet />;
}
