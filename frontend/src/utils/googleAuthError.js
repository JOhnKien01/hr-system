// Short, user-facing text for a failed Google sign-in start.
//
// The desktop shell rejects `auth:google-open` with raw Chromium/Electron text
// (`Error invoking remote method ... ERR_ABORTED (-3) loading 'data:text/html...`).
// That text is hundreds of characters long and breaks the login notice box, so
// never show it directly: map it to one short sentence and log the raw error.

export function friendlyGoogleAuthError(err, fallback = "Google sign-in could not be started. Please try again.") {
  const raw = String(err?.message || err || "");

  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|Failed to fetch|NetworkError|ECONNREFUSED|ERR_CONNECTION/i.test(raw)) {
    return "No internet connection. Check your connection and try again.";
  }
  if (/ERR_TIMED_OUT|ETIMEDOUT|timed out/i.test(raw)) {
    return "Google sign-in timed out. Please try again.";
  }
  if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/i.test(raw)) {
    return "Google sign-in was interrupted. Please try again.";
  }
  if (/ERR_CERT|ERR_SSL/i.test(raw)) {
    return "Cannot connect to Google securely. Check your connection and try again.";
  }
  // Any other raw desktop/IPC error is technical text; do not print it.
  if (/Error invoking remote method|data:text\/html|https?:\/\//i.test(raw)) {
    return fallback;
  }
  return raw.trim() || fallback;
}
