import { useState } from "react";

// One identity prompt at a time. `requireAuth(action)` resolves with the
// verified passcode, or null when the user cancels, so callers can simply
// `if (!passcode) return;` before starting the sensitive action.
export default function useServiceRecordAuth() {
  const [authPrompt, setAuthPrompt] = useState(null);

  const requireAuth = (action) =>
    new Promise((resolve) => setAuthPrompt({ action, resolve }));

  const finishAuth = (passcode) => {
    authPrompt?.resolve(passcode);
    setAuthPrompt(null);
  };

  return { authPrompt, requireAuth, finishAuth };
}
