import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useBlocker } from "react-router-dom";
import { useSecurityPasscode } from "../../context/SecurityPasscodeContext";
import SecurityPasscodeScreen from "./SecurityPasscodeScreen";
import "../../styles/components/SecurityPasscode.css";

// Keeps authenticated content mounted while locked so the same page resumes
// exactly where it was after unlock. Content is hidden and inert, never
// interactable, while the lock screen is shown.
//
// This is a UI convenience, not server-side authorization: the session cookie
// stays valid while locked, so another tab, devtools, or a direct API client
// bypasses the lock. Server-side protection comes from endpoints re-verifying
// the passcode (see middleware/requirePasscode.js), never from this gate.
export default function SecurityPasscodeGate({ children }) {
  const { status } = useSecurityPasscode();
  const locked = status !== "unlocked";

  // While locked, prevent browser back/forward and in-app navigation from
  // moving away from the current page. Without this, pressing back during the
  // lock screen changes the underlying URL, so unlocking lands on whatever
  // page the browser navigated to (often /admin for admins).
  // Only block navigation after the initial route has mounted. Blocking the
  // first navigation makes PublicRoute redirect an authenticated admin to
  // /admin, which is the bug we are fixing.
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const blocker = useBlocker(locked && ready);
  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);

  return (
    <>
      <div hidden={locked} aria-hidden={locked} inert={locked}>
        {children}
      </div>

      {/* Portaled to <body> in a fixed layer above every app modal, so a
          dialog that was open when the idle lock fired cannot cover the lock
          screen or be clicked through it. */}
      {locked
        ? createPortal(
            <div className="security-passcode-layer">
              <SecurityPasscodeScreen />
            </div>,
            document.body
          )
        : null}
    </>
  );
}
