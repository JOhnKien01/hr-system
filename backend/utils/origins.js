// One origin policy for CORS and the WebSocket handshake. Keeping it shared
// means a deployment that locks down CORS cannot accidentally leave /ws open.
const extraOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Accept localhost/LAN origins on any port plus any explicit CORS_ORIGINS —
// Vite can pick arbitrary ports, and devs frequently switch LAN IPs. The
// private ranges cover 192.168/16, 10/8 and 172.16–31/12.
const PRIVATE_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;

function isAllowedOrigin(origin) {
<<<<<<< HEAD
  if (!origin) return true; // non-browser clients send no Origin
=======
  if (!origin) return false; // reject missing/falsy origins (guide §1); non-browser clients must send an Origin or use same-origin
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  if (extraOrigins.length > 0) {
    // Explicit allow-list mode: only the configured origins are accepted,
    // so a deployment that sets CORS_ORIGINS is not also open to every
    // localhost/LAN address (audit #30).
    return extraOrigins.includes(origin);
  }
  return PRIVATE_ORIGIN.test(origin);
}

module.exports = { isAllowedOrigin };
