import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { getMe } from "../api/authApi";
import { setActor } from "../api/historyApi";
import OfflineSessionGuard from "../components/OfflineSessionGuard";

function signalDesktopReady() {
  if (typeof window !== "undefined" && window.desktopAPI?.appReady) {
    try { window.desktopAPI.appReady(); } catch {}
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
          setStatus("ok");
        } else {
          setActor(null);
          setStatus("guest");
        }
      })
      .catch(() => {
        // Transport failure (backend down, network gone) — NOT the same as
        // being signed out. Never render the guards as if the session died.
        if (active) setStatus("offline");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== "checking") signalDesktopReady();
  }, [status]);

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
  // Backend unreachable: keep the user in the app via OfflineSessionGuard —
  // it never pretends the session ended, offers explicitly supported offline
  // work (forms + auto-saved drafts), and revalidates when the backend is
  // reachable again.
  if (status === "offline") {
    return <OfflineSessionGuard />;
  }

  return <Outlet />;
}

