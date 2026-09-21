/**
 * Cleans UI display strings to remove stray double-quote characters (") and
 * typographic quote marks that may have been persisted from imported data.
 * Used for labels shown in filters/dropdowns — values are intentionally left
 * untouched so lookups still match the stored data.
 */
export function cleanDisplayLabel(label) {
  if (typeof label !== "string") return label;
  return label
    .replace(/^"+|"+$/g, "")
    .replace(/[“”]/g, "")
    .trim();
}