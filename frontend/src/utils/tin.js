// TIN rules for the whole app - the single source of truth.
//
//   • canonical (stored) form : digits only, e.g. "129687942000"
//   • display / input form    : the same digits in groups of three,
//                               e.g. "129-687-942-000"
//   • EXACTLY TIN_MAX_DIGITS digits (12). The DB column is varchar(20), so a
//     TIN WITH its separators (15 characters) still fits.
//
// Values entered or pasted by the user are capped at TIN_MAX_DIGITS digits
// (see sanitizeTin), and validation requires exactly that many. Values that
// are already stored are never touched: normalizeTin() passes them through
// unchanged, so display keeps regrouping their existing digits without
// truncating or rewriting them.

// Matches a TIN that is exactly the expected digits, once the display
// separators are removed.
export const TIN_PATTERN = /^\d{12}$/;

export const TIN_MAX_DIGITS = 12;

// Digits only, capped at the expected length. Use for anything typed by the
// user; pasting more digits than the TIN holds cannot push extra ones in.
export function sanitizeTin(raw) {
  return (raw || "").replace(/\D/g, "").slice(0, TIN_MAX_DIGITS);
}

// The canonical stored form: digits only, no separators. Never caps, so a
// value that is already stored is passed through unchanged.
export function normalizeTin(raw) {
  return (raw || "").replace(/\D/g, "");
}

// Groups the digits in threes: 129687942000 -> 129-687-942-000.
function groupInThrees(digits) {
  return digits ? digits.match(/.{1,3}/g).join("-") : "";
}

// How a TIN is shown (profile cards, tables, exports). Stored values keep
// their digits; only the grouping is added.
export function formatTinDisplay(raw) {
  return groupInThrees(normalizeTin(raw));
}

// How a TIN is shown while it is being typed: same grouping, but the length
// is capped so a paste cannot push in an absurdly long value.
export function formatTinInput(raw) {
  return groupInThrees(sanitizeTin(raw));
}

// Search helper: compares a stored TIN with what the user typed, ignoring
// the separators on both sides ("129-687" finds "129687942000"). A search
// term without digits never matches a TIN.
export function matchesTin(value, term) {
  const termDigits = normalizeTin(term);
  if (!termDigits) return false;
  return normalizeTin(value).includes(termDigits);
}
