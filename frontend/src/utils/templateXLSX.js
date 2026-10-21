import JSZip from "jszip";

// Shared helpers for the template-based exports (Service Record,
// Employee Data Only, the CSV document header). Each export loads its
// template from public/templates/, fills it and saves a NEW file — so
// logos, merges, fonts, borders and fixed column widths survive.

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const templateUrl = (name) =>
  `${import.meta.env?.BASE_URL ?? "/"}templates/${name}`;

// Templates are big (the Service Record workbook is over a megabyte) and
// are read on every export and every XLSX preview — so they are kept in
// memory once fetched. The buffer is never written to.
const templateCache = new Map();

export async function fetchTemplateBuffer(name) {
  if (templateCache.has(name)) return templateCache.get(name);

  const response = await fetch(templateUrl(name));
  if (!response.ok) throw new Error(`Template not found (${response.status})`);

  const buffer = await response.arrayBuffer();
  templateCache.set(name, buffer);
  return buffer;
}

export async function fetchTemplate(name) {
  return JSZip.loadAsync(await fetchTemplateBuffer(name));
}

export function saveBytes(bytes, fileName) {
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export const esc = (value) =>
  String(value)
    .replace(/(?![\t\n\r])\p{Cc}/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

export function cellXml(ref, style, text, { number = false } = {}) {
  if (number) {
    const digits = String(text).replace(/[^\d]/g, "");
    return `<c r="${ref}" s="${style}" t="n"><v>${digits}</v></c>`;
  }
  return text === "" || text == null
    ? `<c r="${ref}" s="${style}"/>`
    : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
}

// Rough wrapped-line count for a fixed-width column. Excel won't autofit
// rows on open, so heights come from here; `width` is the template's column
// width in Excel character units.
// ponytail: one char per unit is a rough proxy for Calibri 11; refine with
// real font metrics if rows visibly come up short/long.
export function wrapLines(text, width) {
  const charsPerLine = Math.max(1, Math.round(width * 0.95));
  let lines = 1;
  let len = 0;
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (len && len + 1 + word.length <= charsPerLine) {
      len += 1 + word.length;
      continue;
    }
    if (len) lines++;
    lines += Math.floor((word.length - 1) / charsPerLine);
    len = ((word.length - 1) % charsPerLine) + 1;
  }
  return lines;
}