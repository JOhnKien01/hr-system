import PasswordStrengthMeter from "./PasswordStrengthMeter";

// Alias: renders the password requirement checklist (and strength bar) consistently.
export default function PasswordRequirements(props) {
  return <PasswordStrengthMeter {...props} />;
}
