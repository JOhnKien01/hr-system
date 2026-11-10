// Single source of truth for the backend base URL.
//
// VITE_API_URL wins when set (e.g. the backend is on another host). When it is
// unset, requests go to the same-origin `/api` path served by Vite's proxy —
// the documented default. Modules are also imported by the test runner
// outside Vite, where `import.meta.env` is undefined, hence optional chaining.
const API_URL =
  (import.meta.env?.VITE_API_URL || "").trim().replace(/\/+$/, "") || "/api";

export default API_URL;
