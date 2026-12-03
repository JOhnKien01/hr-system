// Canonical account-password validation utility.
// Re-exports the established policy from passwordRules.js so existing imports
// keep working, and adds confirmation matching for password create/reset forms.
// Backend mirror: backend/middleware/auth.js (PASSWORD_PATTERN / invalidPasswordReason).
export {
  PASSWORD_RULES,
  PASSWORD_REQUIREMENTS_MESSAGE,
  passwordRequirements,
  passwordRequirementChecks,
  passwordScore,
  passwordStrength,
  passwordStrengthPercent,
  isPasswordValid,
} from "./passwordRules.js";

import { isPasswordValid, PASSWORD_REQUIREMENTS_MESSAGE } from "./passwordRules.js";

export function validateNewPassword(password) {
  const value = String(password || "");
  if (!value) return "Password is required.";
  if (!isPasswordValid(value)) return PASSWORD_REQUIREMENTS_MESSAGE;
  return "";
}

export function validatePasswordConfirmation(password, confirmation) {
  const confirm = String(confirmation || "");
  if (!confirm) return "Please confirm your password.";
  if (String(password || "") !== confirm) return "Passwords do not match.";
  return "";
}
