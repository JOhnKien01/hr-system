import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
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
  const locked = status !== "unlocked";

  return (
    <>
      <div hidden={locked} aria-hidden={locked} inert={locked}>
        {children}
      </div>

      {locked ? <SecurityPasscodeScreen /> : null}
    </>
  );
}
