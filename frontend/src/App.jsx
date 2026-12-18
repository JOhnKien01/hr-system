import { RouterProvider } from "react-router-dom";
import { router } from "../src/routes/index";
import ToastHost from "./components/ui/ToastHost";
import { useEffect, useState } from "react";
import { purgeExpiredDrafts } from "./utils/drafts";
import { RefreshProvider } from "./context/RefreshContext";
import { ThemeProvider } from "./context/ThemeContext";

export default function App() {
  // Draft expiry sweeps: once at start, then a lazy every-5-minutes pass — the
  // lowest-frequency interval that still keeps an always-running dev tab
  // from accumulating rows.
  useEffect(() => {
    purgeExpiredDrafts();
    const timer = setInterval(purgeExpiredDrafts, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Connectivity guard: keep checking that the frontend can actually reach the
  // backend. If the backend (or its database) is down, surface a clear banner
  // instead of letting every page fail silently with empty data.
  const [backendReachable, setBackendReachable] = useState(true);
  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/health", { credentials: "include" });
        if (active) setBackendReachable(res.ok);
      } catch {
        if (active) setBackendReachable(false);
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  return (
    <ThemeProvider>
      {!backendReachable && (
        <div style={{ background: "#b91c1c", color: "#fff", padding: "8px 12px", textAlign: "center", fontSize: 13, fontWeight: 600 }}>
          Cannot reach the backend server. Please ensure the HRIS-Backend service is running and the database is reachable, then refresh.
        </div>
      )}
      <RefreshProvider>
        <RouterProvider router={router}/>
        {/* One toast stack for the whole app - mounted here so every route
            shares it, and it renders in a portal above the dialogs. */}
        <ToastHost />
      </RefreshProvider>
    </ThemeProvider>
  );
}
