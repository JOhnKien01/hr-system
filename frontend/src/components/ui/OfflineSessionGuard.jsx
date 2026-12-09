import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { getMe } from "../../api/authApi";
import { setActor } from "../../api/historyApi";
import LoadStateMessage from "./LoadStateMessage";
import "./offlineGuard.css";

// Shown when a signed-in surface cannot physically verify the session
// (backend down / network gone). Policy:
//   - A transport failure is NEVER treated as a logout; nothing here clears
//     the session cookie or local state.
//   - "Continue offline" (sessionStorage flag) lets trusted offline work
//     continue — the Add form + its auto-saved drafts. The server still
//     enforces every authorization decision once requests can flow again.
//   - The guard polls and listens for connectivity; when the backend
//     answers again the session is re-validated and the original page is
//     restored. A real 401 after recovery (expired/revoked during the
//     outage) sends the user to sign in — honestly, as "not signed in".
const CONTINUE_KEY = "hris_offline_continue";
const RECHECK_MS = 15 * 1000;

export default function OfflineSessionGuard() {
  const location = useLocation();
  // "landing": offer Retry / Continue. "degraded": inside the app with a
  // banner on top, still revalidating in the background.
  const [mode, setMode] = useState(
    () => (sessionStorage.getItem(CONTINUE_KEY) === "1" ? "degraded" : "landing"),
  );
  const [error, setError] = useState("");

  // true once the backend answers; stopped after navigating back.
  const revalidate = useCallback(async () => {
    try {
      const account = await getMe();
      if (account && account.email) {
        setActor(account.email);
        sessionStorage.removeItem(CONTINUE_KEY);
        return "ok";
      }
      // Server reachable but no session: it really did end (or never
      // existed) — face the login page, no pretending otherwise.
      sessionStorage.removeItem(CONTINUE_KEY);
      return "expired";
    } catch {
      return "down";
    }
  }, []);

  // Background revalidation while the guard is showing.
  useEffect(() => {
    let active = true;
    let timer = null;
    const check = async () => {
      const result = await revalidate();
      if (!active) return;
      if (result === "ok") setMode("recovered");
      if (result === "expired") setMode("expired");
      timer = setTimeout(check, RECHECK_MS);
    };
    check();
    const wake = () => check();
    window.addEventListener("online", wake);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", wake);
    };
  }, [revalidate]);

  const handleRetry = useCallback(async () => {
    setError("");
    const result = await revalidate();
    if (result === "ok") setMode("recovered");
    else if (result === "expired") setMode("expired");
    else setError("The server is still not reachable. Check the backend is running, then try again.");
  }, [revalidate]);

  const handleContinue = useCallback(() => {
    sessionStorage.setItem(CONTINUE_KEY, "1");
    setMode("degraded");
  }, []);

  if (mode === "recovered") {
    return <Navigate to={location.state?.from?.pathname || "/dashboard"} replace />;
  }
  if (mode === "expired") {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  const banner = (
    <div className="offline-guard-banner" role="alert">
      <span>
        The backend is unreachable — pages that need live data will fail until
        it's back. Your current login session has not been invalidated.
      </span>
      <div className="offline-guard-banner__actions">
        <button type="button" onClick={handleRetry}>Retry now</button>
      </div>
    </div>
  );

  if (mode === "degraded") {
    return (
      <>
        {banner}
        <Outlet />
      </>
    );
  }

  return (
    <div className="offline-guard">
      <LoadStateMessage
        variant="error"
        title="Can't reach the server"
        detail={error || "The backend could not be reached to verify your session. Your sign-in has not been invalidated."}
      />
      <div className="offline-guard__actions">
        <button type="button" className="offline-guard__retry" onClick={handleRetry}>
          Retry
        </button>
        <button type="button" onClick={handleContinue}>
          Continue offline (forms & drafts only)
        </button>
      </div>
    </div>
  );
}
