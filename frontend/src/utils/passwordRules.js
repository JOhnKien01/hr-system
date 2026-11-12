// The account password policy, defined once and shared by the Register page
// and the Set New Password page (reset link), so a password accepted on one
// screen is accepted — and a password rejected on one screen is rejected — on
// the other.
//
// Keep this in step with the server: backend/middleware/auth.js
// (PASSWORD_PATTERN) enforces the same five rules and is the authoritative
// boundary. Labels here are the short chips shown under the password field;
// the full wording lives in the backend's invalidPasswordReason().

export const PASSWORD_REQUIREMENTS_MESSAGE =
  "Please meet all password requirements.";

export const PASSWORD_RULES = [
  { key: "length", label: "8 Chars", test: (password) => password.length >= 8 },
  { key: "uppercase", label: "A-Z", test: (password) => /[A-Z]/.test(password) },
  { key: "lowercase", label: "a-z", test: (password) => /[a-z]/.test(password) },
  { key: "number", label: "123", test: (password) => /[0-9]/.test(password) },
  { key: "special", label: "@#$", test: (password) => /[@#$%^&*!]/.test(password) },
];

/** Per-rule pass/fail map, keyed by rule (`length`, `uppercase`, …). */
export function passwordRequirements(password) {
  const value = String(password || "");
  return Object.fromEntries(PASSWORD_RULES.map((rule) => [rule.key, rule.test(value)]));
}

/** Rule list with pass/fail flags, for rendering the live checklist. */
export function passwordRequirementChecks(password) {
  const value = String(password || "");
  return PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(value) }));
}

/** Number of satisfied rules (0–5). */
export function passwordScore(password) {
  return Object.values(passwordRequirements(password)).filter(Boolean).length;
}

/** "", "Weak", "Medium" or "Strong" — the strength meter's label. */
export function passwordStrength(password) {
  const score = passwordScore(password);
  if (score === 0) return "";
  if (score <= 2) return "Weak";
  if (score <= 4) return "Medium";
  return "Strong";
}

/** Progress-bar percentage (0–100) for the strength meter. */
export function passwordStrengthPercent(password) {
  return (passwordScore(password) / PASSWORD_RULES.length) * 100;
}

/** True only when every rule passes — the same check the server makes. */
export function isPasswordValid(password) {
  return Object.values(passwordRequirements(password)).every(Boolean);
}
