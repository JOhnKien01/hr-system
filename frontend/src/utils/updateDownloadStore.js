import { useSyncExternalStore } from "react";

// Update download state lives outside the Settings/About page so a download
// keeps running when the update modal is closed or the user opens another
// page. The shell downloads in the main process; this store keeps the progress,
// result and error and shares them with any component that reads the update.

const initialState = {
  updateResult: null,
  downloading: false,
  progress: 0,
  downloadedPath: null,
  downloadVerified: null,
  downloadError: "",
  downloadNotice: "",
  canceling: false,
  installing: false,
};

let state = { ...initialState };
const listeners = new Set();
let activeToken = null;
let progressUnsub = null;

function setState(patch) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

export function useUpdateDownload() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function formatSpace(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.ceil(bytes / (1024 ** 2))} MB`;
}

export function describeSpaceProblem(space) {
  if (!space || space.enough) return "";
  const parts = [];
  if (space.installFreeBytes != null && space.installFreeBytes < space.installRequiredBytes) {
    parts.push(`drive ${space.installDrive} needs about ${formatSpace(space.installRequiredBytes)} free for the installation, but only ${formatSpace(space.installFreeBytes)} is free`);
  }
  if (!space.sameDrive && space.downloadFreeBytes != null && space.downloadFreeBytes < space.downloadRequiredBytes) {
    parts.push(`drive ${space.downloadDrive} needs about ${formatSpace(space.downloadRequiredBytes)} free for the downloaded setup file, but only ${formatSpace(space.downloadFreeBytes)} is free`);
  }
  if (!parts.length) return "Not enough free space for this update. Free up some space and try again.";
  return `Not enough free space: ${parts.join("; ")}. Free up space on that drive, then try again.`;
}

// Stores a fresh update-check result. A running download or install is kept
// so a background action is never reset by a new check.
export function applyUpdateCheckResult(result) {
  const res = result || null;
  const active = state.downloading || state.installing;
  if (active) {
    setState({ updateResult: res, downloadError: "", downloadNotice: "" });
    return;
  }
  setState({
    updateResult: res,
    downloading: false,
    progress: 0,
    downloadedPath: null,
    downloadVerified: null,
    downloadError: "",
    downloadNotice: "",
    canceling: false,
    installing: false,
  });
}

export async function startDownload(result) {
  const api = typeof window !== "undefined" ? window.desktopAPI : null;
  const target = result || state.updateResult;
  if (!api || typeof api.downloadUpdate !== "function" || !target?.downloadUrl) return;
  if (state.downloading || state.installing) return;

  setState({
    downloadError: "",
    downloadNotice: "",
    downloadedPath: null,
    downloadVerified: null,
  });

  // Check free space again right before downloading in case the disk filled up
  // after the update check.
  if (typeof api.getUpdateSpace === "function") {
    try {
      const space = await api.getUpdateSpace(target.assetSize);
      if (space) {
        setState((prev) => ({
          updateResult: prev.updateResult ? { ...prev.updateResult, space } : prev.updateResult,
        }));
        if (!space.enough) {
          setState({ downloadError: describeSpaceProblem(space) });
          return;
        }
      }
    } catch {}
  }

  const token = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    ? crypto.randomUUID()
    : `dl-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  activeToken = token;
  setState({ downloading: true, canceling: false, progress: 0 });

  progressUnsub = typeof api.onUpdateProgress === "function"
    ? api.onUpdateProgress((p) => {
        if (!p || p.token !== token) return;
        if (p.total) setState({ progress: Math.min(100, Math.round((p.received / p.total) * 100)) });
      })
    : null;

  try {
    const res = await api.downloadUpdate(target.downloadUrl, target.assetName, target.assetDigest, token);
    if (res && res.ok) {
      setState({ downloadedPath: res.path, downloadVerified: Boolean(res.verified), progress: 100 });
    } else if (res && res.canceled) {
      setState({ progress: 0, downloadNotice: "Download canceled." });
    } else {
      setState({ downloadError: (res && res.error) || "Download failed." });
    }
  } catch (e) {
    setState({ downloadError: e?.message || "Download failed." });
  } finally {
    setState({ downloading: false, canceling: false });
    if (activeToken === token) activeToken = null;
    if (typeof progressUnsub === "function") {
      try { progressUnsub(); } catch {}
    }
    progressUnsub = null;
  }
}

export async function cancelActiveDownload() {
  const api = typeof window !== "undefined" ? window.desktopAPI : null;
  const token = activeToken;
  if (!token || !api || typeof api.cancelDownload !== "function") return;
  setState({ canceling: true });
  try {
    await api.cancelDownload(token);
  } catch (e) {
    setState({ canceling: false, downloadError: e?.message || "Could not cancel the download." });
  }
}

// Returns true when the install was attempted, false when the free-space
// check blocked it.
export async function installDownloadedUpdate() {
  const api = typeof window !== "undefined" ? window.desktopAPI : null;
  const filePath = state.downloadedPath;
  const result = state.updateResult;
  if (!filePath || !api || typeof api.installUpdate !== "function") return false;

  setState({ downloadError: "" });

  // Check free space again before setup starts.
  if (typeof api.getUpdateSpace === "function") {
    try {
      const space = await api.getUpdateSpace(result?.assetSize);
      if (space) {
        setState((prev) => ({
          updateResult: prev.updateResult ? { ...prev.updateResult, space } : prev.updateResult,
        }));
        if (!space.enough) {
          setState({ downloadError: describeSpaceProblem(space) });
          return false;
        }
      }
    } catch {}
  }

  setState({ installing: true });
  try {
    const res = await api.installUpdate(filePath);
    if (!res || !res.ok) {
      setState({ installing: false, downloadError: (res && res.error) || "Install failed." });
    }
  } catch (e) {
    setState({ installing: false, downloadError: e?.message || "Install failed." });
  }
  return true;
}
