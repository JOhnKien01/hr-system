// Tag color helpers shared by the picker and the tag form.
// Pure functions only, so the frontend test runner can import this file.

export const TAG_COLOR_PRESETS = [
  { name: "Blue", value: "#3B82F6" },
  { name: "Green", value: "#10B981" },
  { name: "Amber", value: "#F59E0B" },
  { name: "Red", value: "#EF4444" },
  { name: "Violet", value: "#8B5CF6" },
  { name: "Pink", value: "#EC4899" },
  { name: "Teal", value: "#14B8A6" },
  { name: "Slate", value: "#64748B" },
];

export const DEFAULT_TAG_COLOR = TAG_COLOR_PRESETS[0].value;

// "#abc" or "#AABBCC" -> "#AABBCC" (uppercase). Returns "" when invalid.
export function normalizeHexColor(value) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  const short = /^#([0-9a-fA-F]{3})$/.exec(text);
  if (short) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toUpperCase();
  return "";
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

// Accepts #RGB, #RRGGBB, rgb(r, g, b) and rgba(r, g, b, a).
// Returns uppercase "#RRGGBB" or "" when the input is not a color.
export function parseTagColorInput(raw) {
  if (typeof raw !== "string") return "";
  const text = raw.trim();
  if (!text) return "";

  const hex = normalizeHexColor(text);
  if (hex) return hex;

  const rgb = /^rgba?\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.exec(text);
  if (!rgb) return "";
  const parts = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return "";
  return `#${parts.map((n) => clampByte(n).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

// Case-insensitive tag name match (mirrors the server rule).
export function tagNamesEqual(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}
