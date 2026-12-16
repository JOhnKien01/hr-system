import JSZip from "jszip";
import * as XLSX from "xlsx";
import { formatDisplayDate } from "./date.js";
import { cellXml, fetchTemplateBuffer, forceArial, saveBytes, wrapLines } from "./templateXLSX.js";
import { showError } from "./toast.js";
import { maidenNameForExport } from "./employeeExport.js";

// Service Record export, built by filling the official template
// (public/templates/service-record-template.xlsx): everything about the look
// (logos, merges, fonts, borders, certification block) comes from the
// template — only the white cells are written per employee.
//
// Cell map (read off the template):
//   B11 family name · D11 given name · F11 middle name (names on B12/D12/F12)
//   G11 maiden name, just above the instruction on G12/G13
//   B14 date of birth · D14 place of birth (names on B15/D15)
//   rows 24–25 record rows (A From, B To, C Designation, D Status, E Salary,
//   F Station, G W/O Pay, H Date/Cause) · row 26 note · row 29 certified
//   correct · B32 date · E32 signatory · E33 signatory position

const SHEET_PATH = "xl/worksheets/sheet1.xml";
export const SERVICE_RECORD_TEMPLATE_NAME = "service-record-template.xlsx";

const FIRST_ROW = 24;
const LAST_ROW = 25;
const NOTE_ROW = LAST_ROW + 1;
const COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// The record table inside the template: row 21 holds the column headers,
// rows 22-40 hold the records. The preview shows exactly this block.
export const SERVICE_RECORD_HEADER_ROW = FIRST_ROW - 1;
export const SERVICE_RECORD_FIRST_ROW = FIRST_ROW;
const CHARS_PER_LINE = 12;
const LINE_HEIGHT = 15.75;

// Replace the value of an existing template cell, keeping its style.
// `style` overrides the cell's own style when a value is written into a
// cell that only borrowed another one's look.
function setCell(xml, ref, text, { style: forced = null } = {}) {
  const pattern = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xml.match(pattern);
  if (!match) throw new Error(`Template cell ${ref} not found`);
  const style = forced ?? /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
  return xml.replace(pattern, () => cellXml(ref, style, text));
}

// The style of an existing template cell, so a written value keeps the
// template's own look.
function styleOfCell(xml, ref) {
  const match = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`).exec(xml);
  if (!match) return "0";
  return /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
}

const recordRowXml = (rowNum, values, style) => {
  const lines = Math.max(1, ...values.map((value) => wrapLines(value, CHARS_PER_LINE)));
  const cells = COLS.map((col, i) => cellXml(`${col}${rowNum}`, style, values[i])).join("");
  return `<row r="${rowNum}" ht="${lines * LINE_HEIGHT}" customHeight="1">${cells}</row>`;
};

const rowPattern = (rowNum) => new RegExp(`<row r="${rowNum}"(?:\\s[^>]*)?>[\\s\\S]*?</row>`);

// The template prints the three names' field names in the cells the values
// go into (B11/D11/F11 hold "(Family Name)", "(Given Name)",
// "(Middle Name)"). Each value takes that cell and its name moves one row
// down, so the form reads value first, its field name beneath — as the
// printed form does. [value cell, label cell].
const NAME_LABELS = [
  ["B11", "B12"], // (Family Name)
  ["D11", "D12"], // (Given Name)
  ["F11", "F12"], // (Middle Name)
];

// The date and place of birth sit in the empty ruled row just above the
// template's own "(Date of Birth)" / "(Place)" labels, so those two read as
// value-on-top, name-beneath without any row of their own being moved.
const DATE_OF_BIRTH_CELL = "B14";
const PLACE_OF_BIRTH_CELL = "D14";
const DATE_OF_BIRTH_LABEL_CELL = "B15";
const PLACE_OF_BIRTH_LABEL_CELL = "D15";
// The blank cell above the template's "(If married woman...)" note.
const MAIDEN_NAME_CELL = "G11";

// The form's typography, as the PDF form prints it: the filled-in value in
// bold Times New Roman, the field's name under it small — the same pairing
// the service record PDF draws.
const STYLES_PATH = "xl/styles.xml";

// The template carries no ruled-with-bold or ruled-with-small formats, so
// the four the filled fields need are appended to its own style table: a
// bold value, its name centred under a rule, its name left aligned under a
// rule, and a bold value with no rule of its own.
function addFormStyles(stylesXml) {
  const count = Number(/<cellXfs[^>]*count="(\d+)"/.exec(stylesXml)?.[1] ?? 0);
  const ruled = (fontId, centered, borderId = 2) =>
    `<xf numFmtId="0" fontId="${fontId}" fillId="0" borderId="${borderId}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">` +
    `<alignment horizontal="${centered ? "center" : "left"}"/></xf>`;
  const added = [
    ruled(2, true), // bold Times New Roman 12, centred, ruled above
    ruled(5, true), // Times New Roman 8, centred, ruled above
    ruled(5, false), // Times New Roman 8, left, ruled above
    ruled(2, true, 0), // bold Times New Roman 12, centred, no rule
    ruled(2, true, 1), // bold Times New Roman 12, centred, ruled below
  ];

  const xml = stylesXml
    .replace(
      /(<cellXfs[^>]*count=")(\d+)(")/,
      (_, head, _count, tail) => `${head}${count + added.length}${tail}`,
    )
    .replace("</cellXfs>", `${added.join("")}</cellXfs>`);

  return {
    xml,
    value: String(count),
    name: String(count + 1),
    field: String(count + 2),
    plainValue: String(count + 3),
    maidenName: String(count + 4),
  };
}

// The record rows print every value centred in its cell, like the PDF form.
// Clones the template's record cell format and adds centre alignment.
function addCenteredStyle(stylesXml, styleId) {
  const block = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, value: styleId };

  const xfs = block[1].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? [];
  const target = xfs[Number(styleId)];
  if (!target) return { xml: stylesXml, value: styleId };

  const attrs = /<xf\b([^>]*?)\/?>/.exec(target)?.[1] ?? "";
  const inner = /<xf\b[^>]*>([\s\S]*?)<\/xf>/.exec(target)?.[1] ?? "";
  const baseAttrs = attrs
    .replace(/\sapplyAlignment="[^"]*"/, "")
    .replace(/\/\s*$/, "")
    .trim();
  const centered =
    `<xf ${baseAttrs} applyAlignment="1">` +
    `<alignment horizontal="center"/>` +
    inner.replace(/<alignment\b[^>]*\/>/g, "") +
    `</xf>`;

  const xml = stylesXml
    .replace(
      /(<cellXfs[^>]*count=")(\d+)(")/,
      (_, head, count, tail) => `${head}${Number(count) + 1}${tail}`,
    )
    .replace("</cellXfs>", `${centered}</cellXfs>`);

  return { xml, value: String(xfs.length) };
}

// The form's own rules are the only lines it shows: the spreadsheet's cell
// grid is switched off for the sheet, so blank cells around the name and
// birthdate blocks stay white instead of being ruled into a grid.
function hideGridlines(xml) {
  return xml.replace(/<sheetView\b([^>]*?)(\/?)>/, (full, attrs, slash) =>
    /showGridLines=/.test(attrs)
      ? full.replace(/showGridLines="[^"]*"/, 'showGridLines="0"')
      : `<sheetView${attrs} showGridLines="0"${slash}>`,
  );
}

// Moves everything from the note row down so inserted records stay above it.
function shiftRowsDown(xml, by) {
  const shiftRef = (ref) => ref.replace(/([A-Z]+)(\d+)/, (_, c, r) => `${c}${Number(r) >= NOTE_ROW ? Number(r) + by : r}`);
  return xml
    .replace(/<row r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g, (full, r, attrs, inner) => {
      if (Number(r) < NOTE_ROW) return full;
      const cells = inner.replace(/<c r="([A-Z]+\d+)"/g, (_, ref) => `<c r="${shiftRef(ref)}"`);
      return `<row r="${Number(r) + by}"${attrs}>${cells}</row>`;
    })
    .replace(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"\/>/g, (_, a, b) => `<mergeCell ref="${shiftRef(a)}:${shiftRef(b)}"/>`)
    // The sheet's dimension has to grow with it, or the moved rows fall
    // outside it and are dropped when the workbook is read back.
    .replace(
      /<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"/,
      (_, start, column, row) => `<dimension ref="${start}:${column}${Number(row) + by}"`,
    );
}

const salaryText = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  return Number.isNaN(num)
    ? String(value)
    : `${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pa`;
};

// Same representation the Service Record table shows: the Original Appointment flag
// or the stored separation cause. Nothing is concatenated or invented.
const recordValues = (record, index, lastOpenIndex) => [
  formatDisplayDate(record.date_from),
  record.date_to ? formatDisplayDate(record.date_to) : index === lastOpenIndex ? "Present" : "",
  record.designation ?? "",
  record.status ?? "",
  salaryText(record.salary),
  record.station ?? "",
  record.leave_without_pay ?? "",
  Number(record.is_original_appointment) ? "Original Appointment" : record.separation_cause ?? "",
];

// Pure builder (no fetch/DOM) so it can be verified in Node. Returns the new .xlsx bytes.
// `details` are the values the HR officer may have edited before exporting —
// they override the name and date of birth the record carries.
export async function buildServiceRecordXLSX(templateBuffer, employee, records = [], details = null) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = hideGridlines(await zip.file(SHEET_PATH).async("string"));

  // The template's own field names, read before the values take their cells.
  const templateWorkbook = XLSX.read(new Uint8Array(templateBuffer), {
    type: "array",
  });
  const templateSheet = templateWorkbook.Sheets[templateWorkbook.SheetNames[0]];
  const labels = NAME_LABELS.map(([, to]) => ({
    to,
    text: String(templateSheet[to]?.v ?? ""),
  }));
  const birthLabels = [
    DATE_OF_BIRTH_LABEL_CELL,
    PLACE_OF_BIRTH_LABEL_CELL,
  ].map((cell) => ({ cell, text: String(templateSheet[cell]?.v ?? "") }));

  // The bold value and the small field name the birth row is printed with.
  const stylesFile = zip.file(STYLES_PATH);
  const formStyles = stylesFile
    ? addFormStyles(await stylesFile.async("string"))
    : null;
  if (formStyles) zip.file(STYLES_PATH, forceArial(formStyles.xml));

  // The form carries two rules only: one under the three names, one under the
  // date and place. The template's other rules (above the names, above the
  // birthdate, around the margin notes) are dropped, so those values sit on
  // white space like the printed form.
  const nameValueStyle = styleOfCell(xml, "A10"); // bold Times New Roman 12
  const maidenNameStyle = formStyles?.maidenName ?? "13";
  const nameLabelStyle = formStyles?.field ?? styleOfCell(xml, "G12");
  const birthValueStyle = formStyles?.plainValue ?? styleOfCell(xml, DATE_OF_BIRTH_LABEL_CELL);
  const birthLabelStyle = formStyles?.name ?? styleOfCell(xml, DATE_OF_BIRTH_LABEL_CELL);

  for (const ref of ["B10", "C10", "D10", "E10", "F10"]) {
    xml = setCell(xml, ref, "", { style: nameValueStyle }); // above the names
  }
  const values = details || {};
  const names = [
    ["B11", values.familyName ?? employee?.last_name ?? ""],
    ["D11", values.givenName ?? employee?.first_name ?? ""],
    ["F11", values.middleName ?? employee?.middle_name ?? ""],
  ];
  for (const [cell, text] of names) {
    xml = setCell(xml, cell, text, { style: nameValueStyle });
  }
  xml = setCell(xml, MAIDEN_NAME_CELL, maidenNameForExport(employee), {
    style: maidenNameStyle,
  });

  xml = setCell(
    xml,
    DATE_OF_BIRTH_CELL,
    formatDisplayDate(values.dateOfBirth ?? employee?.date_of_birth),
    { style: birthValueStyle },
  );
  const placeOfBirth =
    String(values.placeOfBirth ?? "").trim() || String(employee?.birthplace ?? "").trim();
  xml = setCell(xml, PLACE_OF_BIRTH_CELL, placeOfBirth, {
    style: birthValueStyle,
  });

  // A merged box draws its edge one cell at a time, so every cell of the
  // box carries the same rule — otherwise the line stops at the merge.
  for (const ref of ["C14", "E14", "F14"]) {
    xml = setCell(xml, ref, "", { style: birthValueStyle });
  }
  for (const ref of ["C15", "E15", "F15"]) {
    xml = setCell(xml, ref, "", { style: birthLabelStyle });
  }

  // The field names go in, one row under the value they describe. The gap
  // cells carry the same rule, so the line under the three names runs the
  // full width of the block instead of breaking between them.
  xml = setCell(xml, "C12", "", { style: nameLabelStyle });
  xml = setCell(xml, "E12", "", { style: nameLabelStyle });
  for (const label of labels) {
    xml = setCell(xml, label.to, label.text, { style: nameLabelStyle });
  }
  for (const label of birthLabels) {
    xml = setCell(xml, label.cell, label.text, { style: birthLabelStyle });
  }

  // The certification block: the date on the left, the signatory on the right.
  if (values.certificationDate) {
    xml = setCell(xml, "B32", values.certificationDate);
  }
  // C32 is a blank spacer; drop the template's bottom rule under it.
  xml = setCell(xml, "C32", "", { style: "1" });
  if (values.signatoryName) {
    xml = setCell(xml, "E32", values.signatoryName);
  }
  if (values.signatoryPosition) {
    xml = setCell(xml, "E33", values.signatoryPosition);
  }

  // The record rows take the style of the template's own empty row, with
  // every value centred in its cell.
  const recordStyle = styleOfCell(xml, `A${FIRST_ROW}`);
  const centeredRecordStyle = formStyles
    ? addCenteredStyle(formStyles.xml, recordStyle)
    : { xml: null, value: recordStyle };
  if (centeredRecordStyle.xml) {
    zip.file(STYLES_PATH, forceArial(centeredRecordStyle.xml));
  }

  const list = records ?? [];
  const extra = Math.max(0, list.length - (LAST_ROW - FIRST_ROW + 1));
  if (extra) xml = shiftRowsDown(xml, extra);

  const lastOpenIndex = list.findLastIndex((record) => !record.date_to);
  let overflow = "";
  // Always rewrite the first row so the template's sample record is cleared.
  for (let i = 0; i < Math.max(list.length, 1); i++) {
    const rowNum = FIRST_ROW + i;
    const row = recordRowXml(
      rowNum,
      list[i] ? recordValues(list[i], i, lastOpenIndex) : Array(8).fill(""),
      centeredRecordStyle.value,
    );
    if (rowNum <= LAST_ROW) xml = xml.replace(rowPattern(rowNum), () => row);
    else overflow += row;
  }
  if (overflow) xml = xml.replace(rowPattern(LAST_ROW), (last) => last + overflow);

  zip.file(SHEET_PATH, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

const fileSafe = (text) => String(text ?? "").trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_");

export async function exportEmployeeServiceRecordsXLSX(
  employee,
  serviceRecords,
  { details = null } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }
  try {
    const buffer = await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME);
    const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords, details);

    const name = [fileSafe(employee.first_name), fileSafe(employee.last_name)].filter(Boolean).join("_") || "Employee";
    const fileName = `${name}_Service_Record.xlsx`;
    saveBytes(built, fileName);

    // The written workbook is returned so the audit log can retain the exact
    // file the user received.
    return { bytes: built, fileName };
  } catch (err) {
    console.error("Service Record XLSX export failed:", err);
    showError("Could not export the Service Record. Please try again.", {
      key: "export",
    });
    return null;
  }
}

// The XLSX preview: the real workbook is built and read back, so the
// preview shows the very cells the download writes. Only the record
// table is shown — the letterhead rows above it are not part of the
// data, and the note/certification block below it is not either.
export async function buildServiceRecordXLSXPreview(
  employee,
  serviceRecords = [],
  { templateBytes = null, details = null } = {}
) {
  const buffer =
    templateBytes ?? (await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME));
  const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords, details);
  const workbook = XLSX.read(built, { type: "array" });

  return {
    sheets: workbook.SheetNames.map((name) => {
      const all = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
        header: 1,
        blankrows: true,
        defval: "",
      });

      const end = SERVICE_RECORD_FIRST_ROW - 1 + (serviceRecords?.length ?? 0);

      return {
        name,
        rows: all.slice(SERVICE_RECORD_HEADER_ROW - 1, end),
        startRow: SERVICE_RECORD_HEADER_ROW,
      };
    }),
  };
}
