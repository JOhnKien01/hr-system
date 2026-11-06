// Shared validation for the Security Passcode. The backend re-checks the same
// rules; this copy gives immediate feedback. Case-sensitivity matters: values
// are tested exactly as entered.
const MIN_LENGTH = 6;
const MAX_LENGTH = 32;

export const SECURITY_PASSCODE_MIN_LENGTH = MIN_LENGTH;
export const SECURITY_PASSCODE_MAX_LENGTH = MAX_LENGTH;

export function securityPasscodeChecks(value) {
  const passcode = String(value ?? "");

  return [
    {
      label: `At least ${MIN_LENGTH} characters`,
      met: passcode.length >= MIN_LENGTH,
    },
    {
      label: `No more than ${MAX_LENGTH} characters`,
      met: passcode.length >= 1 && passcode.length <= MAX_LENGTH,
    },
    {
      label: "At least one letter",
      met: /[A-Za-z]/.test(passcode),
    },
    {
      label: "At least one number",
      met: /[0-9]/.test(passcode),
    },
  ];
}

export function validateSecurityPasscode(value) {
  const passcode = String(value ?? "");

  if (!passcode) return "Enter a Security Passcode.";
  if (passcode.length < MIN_LENGTH) {
    return `Security Passcode must be at least ${MIN_LENGTH} characters.`;
  }
  if (passcode.length > MAX_LENGTH) {
    return `Security Passcode must be no more than ${MAX_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(passcode) || !/[0-9]/.test(passcode)) {
    return "Security Passcode must include at least one letter and one number.";
  }
  return "";
}

export function validateSecurityPasscodeConfirmation(value, confirmation) {
  const passcodeError = validateSecurityPasscode(value);
  if (passcodeError) return passcodeError;
  if (String(value) !== String(confirmation)) {
    return "Confirmation does not match the Security Passcode.";
  }
  return "";
}
