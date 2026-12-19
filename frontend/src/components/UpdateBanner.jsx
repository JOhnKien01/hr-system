import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useUpdateDownload } from "../utils/updateDownloadStore";

// Desktop-only update notice. It is mounted inside MainLayout and
// SecurityPasscodeGate, so it never appears on the login page or the lock
// screen. Its button opens Settings > About, where the update can be
// checked, downloaded and installed from the single Updates control.
export default function UpdateBanner() {
  const navigate = useNavigate();
  const location = useLocation();
  const { downloading, downloadedPath, installing } = useUpdateDownload();
  const [updateInfo, setUpdateInfo] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const api = typeof window !== "undefined" ? window.desktopAPI : null;
    if (!api || typeof api.checkForUpdates !== "function") return undefined;
    let active = true;
    api.checkForUpdates().then((res) => {
      if (active && res && res.updateAvailable) setUpdateInfo(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (
    !updateInfo ||
    dismissed ||
    location.pathname.startsWith("/settings/about") ||
    downloading ||
    downloadedPath ||
    installing
  ) return null;

  return (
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
        onClick={() => {
          setDismissed(true);
          navigate("/settings/about", { state: { openUpdate: true } });
        }}
        style={{ background: "#2563eb", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 10px", cursor: "pointer" }}
      >
        View update
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        style={{ background: "transparent", color: "#fff", border: "none", cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
        aria-label="Dismiss"
      >
        ×
      </button>
    </div>
  );
}
