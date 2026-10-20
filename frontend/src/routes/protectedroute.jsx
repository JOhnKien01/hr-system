import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { getMe } from "../api/authApi";
import { setActor } from "../api/historyApi";

// The truth about "signed in" lives in the backend's httpOnly session cookie —
// never on the client. This route verifies the session with the server before
// rendering anything, and reports the verified user as the audit actor.
export default function ProtectedRoute() {
  const location = useLocation();
  const [status, setStatus] = useState("checking"); // checking | ok | guest
  const [user, setUser] = useState(null);

  useEffect(() => {
    let active = true;
    getMe().then((account) => {
      if (!active) return;
      if (account && account.email) {
        setActor(account.email); // Google sign-in lands here without passing LoginPage
        setUser(account);
        setStatus("ok");
      } else {
        setActor(null);
        setStatus("guest");
      }
    });
    return () => { active = false; };
  }, []);

  if (status === "checking") return null; // avoid login-page flash while checking
  if (status === "guest") {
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
