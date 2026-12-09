import { useEffect, useState } from "react";

import { formatLockoutCountdown } from "../utils/securityPasscode";

// Turns the server's Security Passcode lockout expiration (ISO string) into a
// live countdown for confirmation dialogs. The expiration always comes from
// the server; the local tick only drives the display, so a client clock change
// cannot shorten the lockout.
export default function useLockoutCountdown(lockedUntil) {
  const [now, setNow] = useState(() => Date.now());
  const untilMs = lockedUntil ? new Date(lockedUntil).getTime() : 0;
  const locked = Number.isFinite(untilMs) && untilMs > now;

  // Re-read the clock when a new expiration arrives (a fresh failed attempt
  // can move it forward).
  useEffect(() => {
    setNow(Date.now());
  }, [lockedUntil]);

  useEffect(() => {
    if (!locked) return undefined;
    const timerId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [locked]);

  const remainingSeconds = locked ? Math.max(0, Math.ceil((untilMs - now) / 1000)) : 0;

  return {
    locked,
    remainingSeconds,
    message: locked
      ? `Too many incorrect attempts. Try again in ${formatLockoutCountdown(remainingSeconds)}.`
      : "",
  };
}
