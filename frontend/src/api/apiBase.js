// Single source of truth for the backend base URL.
//
// VITE_API_URL wins when set (e.g. the backend is on another host). When it is
// unset, requests go to the same-origin `/api` path served by Vite's proxy —
// the documented default. Modules are also imported by the test runner
// outside Vite, where `import.meta.env` is undefined, hence optional chaining.
const desktopServerUrl =
  typeof window !== "undefined" && window.desktopAPI?.serverUrl
    ? String(window.desktopAPI.serverUrl).trim().replace(/\/+$/, "")
    : "";
// The desktop client receives the server origin it loads the UI from; the API
// is mounted under /api on that same origin (see backend/app.js).
const desktopApiBase = desktopServerUrl
  ? (/\/api$/i.test(desktopServerUrl) ? desktopServerUrl : `${desktopServerUrl}/api`)
  : "";
const API_URL =
  desktopApiBase ||
  (import.meta.env?.VITE_API_URL || "").trim().replace(/\/+$/, "") ||
  "/api";

export default API_URL;

// The WebSocket endpoint shares the HTTP origin (Vite proxies /ws with
// ws:true), so the browser sends the same httpOnly session cookie it uses for
// REST. When VITE_API_URL points at a remote backend, derive the ws host from
// it instead.
export function toWebSocketUrl(apiUrl) {
  if (/^https?:\/\//i.test(apiUrl)) {
    const parsed = new URL(apiUrl);
    parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    parsed.pathname = "/ws";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  }
  const protocol = typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = typeof window !== "undefined" ? window.location.host : "localhost:5173";
  return `${protocol}//${host}/ws`;
}

export const REALTIME_URL = toWebSocketUrl(API_URL);
