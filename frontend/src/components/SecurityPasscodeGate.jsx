import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LayoutDashboard, Shield } from "lucide-react";

import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import { useAccount } from "../context/account";
import SecurityPasscodeScreen from "./SecurityPasscodeScreen";
import "../styles/components/SecurityPasscode.css";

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
  const { account } = useAccount();
  const navigate = useNavigate();
  const locked = status !== "unlocked";
  const prevLockedRef = useRef(locked);
  const [showChoice, setShowChoice] = useState(false);

  useEffect(() => {
    const wasLocked = prevLockedRef.current;
    prevLockedRef.current = locked;
    if (wasLocked && !locked && account?.role === "admin") {
      setShowChoice(true);
    }
    if (locked) setShowChoice(false);
  }, [locked, account?.role]);

  const choose = (target) => {
    setShowChoice(false);
    if (target === "admin") navigate("/admin");
    if (target === "dashboard") navigate("/dashboard");
  };

  return (
    <>
      <div hidden={locked || showChoice} aria-hidden={locked || showChoice} inert={locked || showChoice}>
        {children}
      </div>

      {locked ? <SecurityPasscodeScreen /> : null}

      {!locked && showChoice ? (
        <div className="login-page security-passcode-page">
          <div className="login-wrapper">
            <section className="login-card security-passcode-card" aria-label="Choose where to continue">
              <div className="security-passcode-header">
                <div className="security-passcode-icon"><Shield size={28} aria-hidden="true" /></div>
                <h1>Continue as</h1>
                <p>Select where to go after unlocking.</p>
              </div>
              <button type="button" className="security-passcode-primary" onClick={() => choose("admin")}>
                <Shield size={16} aria-hidden="true" /> Administrator Page
              </button>
              <button type="button" className="security-passcode-secondary" onClick={() => choose("dashboard")}>
                <LayoutDashboard size={16} aria-hidden="true" /> Dashboard
              </button>
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}
