// TIN input rules, shared by every TIN field in the app:
// digits only, at most 15 digits.
//
// sanitizeTin strips everything that is not a digit and caps the length —
// used by the plain text inputs (the inline profile editors).
// formatTinInput groups the digits in threes for display (999-888-777-000)
// and is used by the two add forms. The backend compares digits only, so
// the dashes never leave the browser.
export const TIN_MAX_DIGITS = 15;

export function sanitizeTin(raw) {
  return (raw || "").replace(/\D/g, "").slice(0, TIN_MAX_DIGITS);
}

export function formatTinInput(raw) {
  const digits = sanitizeTin(raw);
  return digits ? digits.match(/.{1,3}/g).join("-") : "";
}
