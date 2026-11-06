import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import SecurityPasscodeScreen from "./SecurityPasscodeScreen";

// Keeps authenticated content mounted while locked so the same page resumes
// exactly where it was after unlock. Content is hidden and inert, never
// interactable, while the lock screen is shown.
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
