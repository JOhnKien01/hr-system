import PasswordStrengthMeter from "./PasswordStrengthMeter";

// Alias: renders the password strength indicator (and requirements) consistently.
export default function PasswordStrengthIndicator(props) {
  return <PasswordStrengthMeter {...props} />;
}
