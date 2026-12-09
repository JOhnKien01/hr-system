import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";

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

export default function AdminRoute() {
  const [status, setStatus] = useState("checking"); // checking | ok | guest | forbidden | offline

  useEffect(() => {
    let active = true;
    getMe()
      .then((account) => {
        if (!active) return;
        if (account && account.email) {
          setActor(account.email);
          setStatus(account.role === "admin" ? "ok" : "forbidden");
        } else {
          setActor(null);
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
  if (status === "guest") return <Navigate to="/" replace />;
  if (status === "forbidden") return <Navigate to="/dashboard" replace />;
  if (status === "offline") return <OfflineSessionGuard />;
  return <Outlet />;
}