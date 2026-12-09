import JSZip from "jszip";
import { saveBlobToFile } from "./exportFile.js";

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

export async function saveBytes(bytes, fileName) {
  const blob = new Blob([bytes], { type: XLSX_MIME });
  return saveBlobToFile(blob, fileName);
}

// Every generated workbook prints in the one application font family.
// The official templates were authored in Aptos / Calibri / Times New Roman,
// so their font table is rewritten to Arial before the file is saved.
export const forceArial = (stylesXml) =>
  stylesXml.replace(/<name val="[^"]*"/g, '<name val="Arial"');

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

// Freezes the header rows (and the first columns) of a SheetJS-written
// workbook.
//
// The community SheetJS build drops ws["!freeze"] on write, so the pane is
// injected into the sheet XML — the same raw-XML approach the template-based
// exports use to keep their letterhead, merges and styles.
export async function freezeHeaderPane(bytes, { rows = 2, columns = 1 } = {}) {
  const zip = await JSZip.loadAsync(bytes);
  const sheetPath = "xl/worksheets/sheet1.xml";
  const sheet = zip.file(sheetPath);
  if (!sheet) return bytes;

  let xml = await sheet.async("string");
  const topLeft = `${columnLetter(columns)}${rows + 1}`;
  const pane =
    `<pane xSplit="${columns}" ySplit="${rows}" topLeftCell="${topLeft}" activePane="bottomRight" state="frozen"/>` +
    `<selection pane="bottomRight" activeCell="${topLeft}" sqref="${topLeft}"/>`;

  if (/<sheetView[^>]*\/>/.test(xml)) {
    xml = xml.replace(
      /<sheetView([^>]*)\/>/,
      `<sheetView$1>${pane}</sheetView>`,
    );
  } else if (/<sheetView[^>]*>/.test(xml)) {
    xml = xml.replace(/(<sheetView[^>]*>)(?!<pane)/, `$1${pane}`);
  } else {
    xml = xml.replace(
      /(<worksheet[^>]*>)/,
      `$1<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>`,
    );
  }

  zip.file(sheetPath, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// Spreadsheet column name for a zero-based index (0 → A, 26 → AA).
export function columnLetter(index) {
  let letter = "";
  let n = index;

  while (n >= 0) {
    letter = String.fromCharCode(65 + (n % 26)) + letter;
    n = Math.floor(n / 26) - 1;
  }

  return letter;
}