import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { getMe } from "../api/authApi";
import { setActor } from "../api/historyApi";
import OfflineSessionGuard from "../components/ui/OfflineSessionGuard";

function signalDesktopReady() {
  if (typeof window !== "undefined" && window.desktopAPI?.appReady) {
<<<<<<< HEAD
    try { window.desktopAPI.appReady(); } catch {}
=======
    try { window.desktopAPI.appReady(); } catch { /* desktop bridge unavailable */ }
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  }
}

// The truth about "signed in" lives in the backend's httpOnly session cookie —
// never on the client. This route verifies the session with the server before
// rendering anything, and reports the verified user as the audit actor.
export default function ProtectedRoute() {
  const location = useLocation();
  const [status, setStatus] = useState("checking"); // checking | ok | guest | offline

  useEffect(() => {
    let active = true;
    getMe()
      .then((account) => {
        if (!active) return;
        if (account && account.email) {
          setActor(account.email); // the verified session is the audit identity
          // A fresh sign-in (no marker yet) must not inherit a previous
          // session's temporarily cached list/search filters.
          try {
            if (sessionStorage.getItem("hris_filter_cache_cleared") !== "1") {
              sessionStorage.removeItem("employees:listUrl");
              sessionStorage.removeItem("positionHistory:listUrl");
              sessionStorage.setItem("hris_filter_cache_cleared", "1");
            }
          } catch {
            /* storage unavailable */
          }
          setStatus("ok");
        } else {
          setActor(null);
          try {
            sessionStorage.removeItem("hris_filter_cache_cleared");
            sessionStorage.removeItem("employees:listUrl");
            sessionStorage.removeItem("positionHistory:listUrl");
          } catch {
            /* storage unavailable */
          }
          setStatus("guest");
        }
      })
      .catch(() => {
        if (active) setStatus("offline");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== "checking") signalDesktopReady();
  }, [status]);

  if (status === "checking") return null;
  if (status === "guest") {
    return <Navigate to="/" state={{ from: location }} replace />;
  }
  if (status === "offline") {
    return <OfflineSessionGuard />;
  }

  return <Outlet />;
}

