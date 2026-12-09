import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";

import { getMe } from "../api/authApi";
import { setActor } from "../api/historyApi";

function signalDesktopReady() {
  if (typeof window !== "undefined" && window.desktopAPI?.appReady) {
<<<<<<< HEAD
    try { window.desktopAPI.appReady(); } catch {}
=======
    try { window.desktopAPI.appReady(); } catch { /* desktop bridge unavailable */ }
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  }
}

// Same source of truth as ProtectedRoute: the session cookie verified by the
// backend. An authenticated visitor can't stash a token in localStorage to
// dodge the redirect any more — there is no client-side auth state at all.
export default function PublicRoute() {
  const [status, setStatus] = useState("checking"); // checking | ok | guest | offline
<<<<<<< HEAD
  const [role, setRole] = useState("");
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

  useEffect(() => {
    let active = true;
    getMe()
      .then((account) => {
        if (!active) return;
        if (account && account.email) {
          setActor(account.email);
<<<<<<< HEAD
          setRole(account.role || "");
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
          setStatus("ok");
        } else {
          setStatus("guest");
        }
      })
      .catch(() => {
        // Transport failure — the user may well still have a valid session;
        // show the login route as-is and let the retry happen on their next
        // action instead of asserting they are signed out.
        if (active) setStatus("offline");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== "checking") signalDesktopReady();
  }, [status]);

  if (status === "checking") return null;
  if (status === "ok") {
    // Authenticated visitors to the root URL land on the Dashboard instead of
    // being forced into the Administration page, which was jarring on refresh.
    return <Navigate to="/dashboard" replace />;
  }

  // guest AND offline both land on the login route (offline already carries
  // ?backend=down from ProtectedRoute when relevant) — the user is already
  // here, so just render it.
  return <Outlet />;
}
