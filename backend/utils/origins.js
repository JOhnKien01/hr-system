// One origin policy for CORS and the WebSocket handshake. Keeping it shared
// means a deployment that locks down CORS cannot accidentally leave /ws open.
const extraOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Accept localhost/LAN/Tailscale origins on any port plus any explicit
// CORS_ORIGINS — Vite can pick arbitrary ports, and devs frequently switch LAN
// IPs. The private ranges cover 192.168/16, 10/8 and 172.16–31/12. Tailscale
// uses 100.64.0.0/10 and MagicDNS names end in .ts.net; clients that load the
// app from a Tailscale address need these, or the WebSocket upgrade is refused.
const PRIVATE_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net)(:\d+)?$/i;

function isAllowedOrigin(origin) {
  if (!origin) return false; // reject missing/falsy origins (guide §1); non-browser clients must send an Origin or use same-origin
  if (extraOrigins.length > 0) {
    // Explicit allow-list mode: only the configured origins are accepted,
    // so a deployment that sets CORS_ORIGINS is not also open to every
    // localhost/LAN address (audit #30).
    return extraOrigins.includes(origin);
  }
  return PRIVATE_ORIGIN.test(origin);
}

module.exports = { isAllowedOrigin };
