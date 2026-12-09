import { RouterProvider,  } from "react-router-dom";
import { router } from "../src/routes/index";
import ToastHost from "./components/ui/ToastHost";
import { useEffect, useState } from "react";
import { purgeExpiredDrafts } from "./utils/drafts";
import { RefreshProvider } from "./context/RefreshContext";
import { ThemeProvider } from "./context/ThemeContext";

export default function App() {
  // Draft expiry sweeps: once at start, then a lazy every-5-minutes pass —
  // the lowest-frequency interval that still keeps an always-running dev tab
  // from accumulating rows.
  useEffect(() => {
    purgeExpiredDrafts();
    const timer = setInterval(purgeExpiredDrafts, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Optional update check (desktop/Electron only). Never blocks startup; if a
  // newer release exists, show a dismissible banner so the user can choose to
  // download it manually.
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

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
  useEffect(() => {
    const api = typeof window !== "undefined" ? window.desktopAPI : null;
    if (!api || typeof api.checkForUpdates !== "function") return undefined;
    let active = true;
    api.checkForUpdates().then((res) => {
      if (!active) return;
      if (res && res.updateAvailable) setUpdateInfo(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleDownloadUpdate = async () => {
    const api = typeof window !== "undefined" ? window.desktopAPI : null;
    const url = updateInfo?.url;
    if (!url) return;
    try {
      if (api && typeof api.openExternal === "function") await api.openExternal(url);
      else window.open(url, "_blank", "noopener");
    } catch {
      window.open(url, "_blank", "noopener");
    }
  };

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
        {updateInfo && !updateDismissed && (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: "fixed",
              bottom: "16px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 14px",
              background: "#1e293b",
              color: "#fff",
              borderRadius: "8px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
              fontSize: "14px",
            }}
          >
            <span>
              A new version ({updateInfo.latest}) is available (you're on {updateInfo.current}).
            </span>
            <button
              type="button"
              onClick={handleDownloadUpdate}
              style={{ background: "#2563eb", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 10px", cursor: "pointer" }}
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              style={{ background: "transparent", color: "#fff", border: "none", cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        )}
      </RefreshProvider>
    </ThemeProvider>
  )}