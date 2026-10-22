// Where the FRONTEND lives, for links that leave the server by email.
//
// Password-reset links carry a token, so the origin they point at is
// security-sensitive: it must be an origin this deployment actually serves,
// never whatever a client happens to send.
//
// Configuration (backend/.env.local):
//
//   APP_BASE_URL        optional. An EXPLICIT frontend origin, e.g.
//                       https://hris.example.gov or http://hris-office.local:5173
//                       Use it for a hostname or a hosted deployment. Leave it
//                       unset for plain LAN use - the address is then detected
//                       automatically and follows the machine to a new network.
//   APP_LAN_ADDRESS     optional. The LAN host (IP or hostname) of the machine
//                       that serves the frontend. Overrides the detection.
//   APP_FRONTEND_PORT   optional. The port the frontend is served on
//                       (default 5173 - the Vite dev server).
//   APP_RESET_PATH      optional. The frontend route the reset link opens
//                       (default /reset-password).
//   APP_ALLOWED_ORIGINS optional, comma-separated. Extra frontend origins the
//                       SAME application is reachable under.
//
// The client may SUGGEST the origin it is running on (so a colleague on
// another machine gets a link that opens on their device), but the suggestion
// is only honoured when it is on the allow-list - the configured base URL,
// the detected LAN origins, or APP_ALLOWED_ORIGINS. A hostile client can
// therefore never redirect a reset link to an address it controls.

const { listLanAddresses, detectPrimaryAddress } = require("./lanAddress");

// The address the OS routes through - the one other devices would use to
// reach this machine. Resolved once and cached; the mailer refreshes it
// before building a link so a network change is picked up.
let primaryAddress = "";

/** Re-detects the routed LAN address (cheap: no packets are sent). */
async function refreshLanAddress() {
  const address = await detectPrimaryAddress();
  if (address) primaryAddress = address;
  return primaryAddress;
}

// Only http/https may appear in a link.
function parseUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

/** "http://host:5173" - origin only, no path. */
function normalizeOrigin(value) {
  const url = parseUrl(value);
  return url ? url.origin : "";
}

/** "http://host:5173/app" - origin plus an optional base path. */
function normalizeBaseUrl(value) {
  const url = parseUrl(value);
  if (!url) return "";
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

/** The port the frontend is served on. */
function frontendPort() {
  const port = String(process.env.APP_FRONTEND_PORT || "5173").trim();
  return /^\d{1,5}$/.test(port) ? port : "5173";
}

/** The frontend route a password-reset link opens. */
function resetPath() {
  const path = String(process.env.APP_RESET_PATH || "/reset-password").trim();
  return path.startsWith("/") ? path : `/${path}`;
}

/** The LAN address of the machine serving the frontend (configured or detected). */
function lanHost() {
  const configured = String(process.env.APP_LAN_ADDRESS || "").trim();
  if (configured) {
    // Accept a bare host, an IP, or a full origin.
    const asOrigin = normalizeOrigin(configured.includes("://") ? configured : `http://${configured}`);
    if (asOrigin) return new URL(asOrigin).hostname;
    return "";
  }

  // The address the OS routes through is the one other devices on this
  // network can reach; fall back to the scored adapter list when it cannot be
  // determined (offline, no default route, unusual setup).
  const known = listLanAddresses().map((c) => c.address);
  if (primaryAddress && known.includes(primaryAddress)) return primaryAddress;

  const [best] = listLanAddresses();
  return best ? best.address : "";
}

/** The configured canonical frontend URL of this deployment. */
function baseUrl() {
  // 1. An explicit origin always wins (hostname / hosted deployment).
  const explicit = normalizeBaseUrl(process.env.APP_BASE_URL);
  if (explicit) return explicit;

  // 2. Otherwise the LAN host of this machine, on the frontend's port.
  const host = lanHost();
  if (!host) return "";
  const port = frontendPort();
  const origin = `http://${host.includes(":") ? `[${host}]` : host}:${port}`;
  return normalizeBaseUrl(origin);
}

/** Every frontend origin this deployment is allowed to link to. */
function allowedOrigins() {
  const list = String(process.env.APP_ALLOWED_ORIGINS || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);

  const base = baseUrl();
  if (base) {
    const baseOrigin = normalizeOrigin(base);
    if (baseOrigin && !list.includes(baseOrigin)) list.push(baseOrigin);
  }

  // The host's own detected LAN addresses are trusted as well: a colleague
  // working on the same machine (or the same LAN) gets a link that opens on
  // their device. Loopback is deliberately NOT trusted - a localhost link
  // would not open on another device.
  const port = frontendPort();
  for (const candidate of listLanAddresses()) {
    const origin = normalizeOrigin(`http://${candidate.address}:${port}`);
    if (origin && !list.includes(origin)) list.push(origin);
  }

  return list;
}

/**
 * The frontend origin a link should point to.
 * @param {string} candidate origin suggested by the client (optional)
 * @returns {string} a trusted origin, or "" when nothing is configured
 */
function resolveFrontendOrigin(candidate) {
  const allowed = allowedOrigins();
  const suggested = normalizeOrigin(candidate);
  if (suggested && allowed.includes(suggested)) return suggested;
  return baseUrl();
}

/** Builds a link into the frontend, e.g. /reset-password?token=... */
function buildFrontendUrl(path, candidateOrigin) {
  const origin = resolveFrontendOrigin(candidateOrigin);
  if (!origin) return "";
  const suffix = String(path || "").startsWith("/") ? path : `/${path}`;
  return `${origin}${suffix}`;
}

/** The password-reset link that goes out by email. */
function buildResetUrl(token, candidateOrigin) {
  if (!token) return "";
  return buildFrontendUrl(`${resetPath()}?token=${encodeURIComponent(token)}`, candidateOrigin);
}

module.exports = {
  baseUrl,
  allowedOrigins,
  resolveFrontendOrigin,
  buildFrontendUrl,
  buildResetUrl,
  normalizeOrigin,
  normalizeBaseUrl,
  frontendPort,
  resetPath,
  lanHost,
  refreshLanAddress,
};
