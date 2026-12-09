// ---------------------------------------------------------------
// COS Certificate Generator — generateCOS.js
// Certificate of Service built on COS-template.pdf.
// Shared rendering path for the live preview AND the download
// (single rendering path; both get identical output).
// ---------------------------------------------------------------

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { properCaseName } from "./generateCOE.js";
import {
  layoutParagraph,
  drawParagraph,
  addWords,
} from "./certificateFlow.js";

const TEMPLATE_URL = "/templates/COS-template.pdf";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// The template separates "Land Transportation Office" and "Central Office"
// (and "Department of Transportation" / "CAR") with an en dash.
const DASH = "\u2013";

// ---------------------------------------------------------------------------
// Template geometry — measured from COS-template.pdf's content stream
// (A4: 595.32 x 841.92, no form fields). Every anchor names the template
// run it was measured from. The template ships with an EXAMPLE certificate
// (sample name, position, dates, signatory); those runs are covered with
// white rects and the real values are drawn in their place, so the
// letterhead and the untouched wording stay as they are.
// ---------------------------------------------------------------------------
const TEMPLATE = {
  size: { width: 595.32, height: 841.92 },

  bodySize: 12,
  rightMargin: 523.4,

  // First paragraph — drawn as ONE flowing block of text:
  //   "This is to certify that NAME, POSITION, is currently engaged as
  //    TYPE personnel by the Land Transportation Office – Central Office
  //    and is assigned at the Department of Transportation – CAR under the
  //    New Registration Unit from DATES."
  // The name and position are inline words, so the paragraph reflows by
  // itself: a longer name or position pushes the rest down a line.
  paragraph: {
    x: 72.02,
    y: 615.34,
    right: 523.4,
    lineHeight: 13.8,
    // The template's paragraph uses 4 lines (615.34 → 573.91) plus one
    // blank line (560.11); the next paragraph starts at 546.31, so the
    // text is shrunk to fit when the values make it longer.
    maxLines: 5,
  },

  // "Issued this " (ends x=131.54) + "<day><sup> day of <Month> <Year>";
  // "at DOTr – CAR, 3K Building..." stays static at x=258.53.
  issued: { x: 131.54, y: 504.91, maxEnd: 258.5, size: 12, supRise: 4 },

  // Signatory block — name above, position below (example values covered).
  signatory: { x: 72.02, nameY: 422.09, positionY: 408.29, maxEnd: 523.4 },
};

// White covers over the example values — tight enough that no static word
// outside the covered band is ever erased.
const COVERS = [
  // The whole first paragraph (its four template lines + the two form
  // rules under the name/position blanks). The paragraph is redrawn as
  // flowing text, so the template's own lines go first.
  { x: 71, y: 558, width: 453.4, height: 67 },
  { x: 130.2, y: 500.2, width: 128.1, height: 17.8 }, // "15th day of June 2026"
  { x: 71, y: 404, width: 452.4, height: 28 }, // signatory name + position
];

function safeText(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

// ---------------------------------------------------------------------------
// DATES — ISO in, display out. Parsed as local calendar dates so the day
// never shifts with the timezone.
// ---------------------------------------------------------------------------

function parseIsoDate(value) {
  const match = safeText(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );

  return Number.isNaN(date.getTime()) ? null : date;
}

// "September 01, 2025"
export function formatMonthDay(value) {
  const date = parseIsoDate(value);
  if (!date) return "";

  return `${MONTHS[date.getMonth()]} ${String(date.getDate()).padStart(
    2,
    "0"
  )}, ${date.getFullYear()}`;
}

// Day, ordinal suffix, month and year for the issuance line.
export function issuedParts(value) {
  const date = parseIsoDate(value) || new Date();
  const day = date.getDate();
  const rem100 = day % 100;

  let suffix = "th";
  if (rem100 < 11 || rem100 > 13) {
    if (day % 10 === 1) suffix = "st";
    else if (day % 10 === 2) suffix = "nd";
    else if (day % 10 === 3) suffix = "rd";
  }

  return {
    day: String(day),
    suffix,
    month: MONTHS[date.getMonth()],
    year: String(date.getFullYear()),
  };
}

// ---------------------------------------------------------------------------
// VALUE SHAPE — every editable field must reach the PDF; blanking one
// prints nothing there.
// ---------------------------------------------------------------------------

const COS_FIELDS = [
  "namePrefix",
  "fullName",
  "position",
  "contractType",
  "engagementDate",
  "separationDate",
  "issuedDate",
  "signatoryName",
  "signatoryPosition",
];

export function createCOSValues(initial = {}) {
  return Object.fromEntries(
    COS_FIELDS.map((key) => [key, safeText(initial?.[key])])
  );
}

// ---------------------------------------------------------------------------
// PDF BUILD — shared by the live preview AND the download.
// ---------------------------------------------------------------------------

export async function buildCOS(values) {
  if (!values) {
    throw new Error("Contract information is missing.");
  }

  const response = await fetch(TEMPLATE_URL);

  if (!response.ok) {
    throw new Error(
      `Could not load the COS PDF template (HTTP ${response.status}).`
    );
  }

  const templateBytes = await response.arrayBuffer();
  const pdfDoc = await PDFDocument.load(templateBytes);
  const page = pdfDoc.getPages()[0];

  pdfDoc.setTitle("CERTIFICATE OF SERVICE");
  pdfDoc.setSubject("Certificate of Service");

  // Times matches the template body font (F1 = TimesNewRoman subset);
  // values the HR officer entered are drawn bold except the position,
  // which stays regular; the template's own wording stays regular.
  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const boldFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const measure = (text, size, bold) =>
    (bold ? boldFont : font).widthOfTextAtSize(text, size);
  const size = TEMPLATE.bodySize;

  // 1. Erase the template's example values.
  COVERS.forEach((cover) => {
    page.drawRectangle({
      x: cover.x,
      y: cover.y,
      width: cover.width,
      height: cover.height,
      color: rgb(1, 1, 1),
    });
  });

  // 2. The certificate sentence — one flowing paragraph. The name and
  //    the position are inline words, so the paragraph reflows on its own.
  // Full name prints in CAPS on the certificate (the modal keeps the
  // title-cased value). The civil title is uppercased here too — only on
  // the name part.
  const nameText = [
    safeText(values.namePrefix).toUpperCase(),
    properCaseName(values.fullName).toUpperCase(),
  ]
    .filter(Boolean)
    .join(" ");

  const positionText = safeText(values.position);
  const contractType = safeText(values.contractType) || "Contract of Service";

  const hired = formatMonthDay(values.engagementDate);
  const end = values.separationDate
    ? formatMonthDay(values.separationDate)
    : "present";

  // Words of the paragraph. "blank" marks the name/position words — the
  // form rule is drawn under them.
  const words = [];

  addWords(words, "This is to certify that", false);
  // The template's grammar: "NAME, POSITION, is currently engaged as …"
  // The comma belongs to the name only when a position follows it.
  if (nameText) addWords(words, positionText ? `${nameText},` : nameText, true, "blank");
  if (positionText) addWords(words, `${positionText},`, false, "blank");
  addWords(words, "is currently engaged as", false);
  addWords(words, contractType, true);
  addWords(
    words,
    `personnel by the Land Transportation Office ${DASH} Central Office and is assigned at the Department of Transportation ${DASH} CAR under the New Registration Unit from`,
    false
  );
  if (hired) addWords(words, `${hired}, to ${end}.`, true);

  const paragraph = TEMPLATE.paragraph;

  // Greedy word wrap at the right margin — the paragraph reflows by
  // itself, so a longer name or position pushes the rest down a line.
  const { lines, size: paragraphSize } = layoutParagraph(words, {
    x: paragraph.x,
    right: paragraph.right,
    size,
    minSize: 8,
    measure,
    maxLines: paragraph.maxLines,
  });

  drawParagraph(page, {
    lines,
    size: paragraphSize,
    x: paragraph.x,
    y: paragraph.y,
    lineHeight: paragraph.lineHeight,
    measure,
    font,
    boldFont,
  });

  // 3. Issuance line — "Issued this 15th day of June 2026" (the ordinal
  //    suffix rides above the baseline, exactly like the template).
  const issued = issuedParts(values.issuedDate);
  const issuedSlot = TEMPLATE.issued;

  const issuedRuns = [
    { text: issued.day, bold: true },
    {
      text: issued.suffix,
      bold: true,
      ratio: 0.67,
      rise: issuedSlot.supRise,
      glue: true,
    },
    { text: " day of ", bold: false },
    { text: issued.month, bold: true },
    { text: " ", bold: false },
    { text: issued.year, bold: true },
    // The template's trailing comma sat inside the covered band.
    { text: ",", bold: false },
  ];

  const runWidth = (run, runSize) =>
    measure(run.text, runSize * (run.ratio ?? 1), Boolean(run.bold));

  const runLineWidth = (runs, runSize) =>
    runs.reduce(
      (sum, run, index) =>
        sum +
        runWidth(run, runSize) +
        (index && !run.glue ? measure(" ", runSize, false) : 0),
      0
    );

  let issuedSize = issuedSlot.size;
  while (
    issuedSize > 9 &&
    runLineWidth(issuedRuns, issuedSize) > issuedSlot.maxEnd - issuedSlot.x
  ) {
    issuedSize -= 0.5;
  }

  let issuedX = issuedSlot.x;

  issuedRuns.forEach((run, index) => {
    if (index && !run.glue) issuedX += measure(" ", issuedSize, false);

    page.drawText(run.text, {
      x: issuedX,
      y: issuedSlot.y + (run.rise ?? 0),
      size: issuedSize * (run.ratio ?? 1),
      font: run.bold ? boldFont : font,
    });

    issuedX += runWidth(run, issuedSize);
  });

  // 4. Signatory — name above, position below.
  const signatoryLine = (text, y) => {
    const value = safeText(text);
    if (!value) return;

    let signatorySize = size;
    while (
      signatorySize > 8 &&
      measure(value, signatorySize, true) >
        TEMPLATE.signatory.maxEnd - TEMPLATE.signatory.x
    ) {
      signatorySize -= 0.5;
    }

    page.drawText(value, {
      x: TEMPLATE.signatory.x,
      y,
      size: signatorySize,
      font: boldFont,
    });
  };

  signatoryLine(values.signatoryName, TEMPLATE.signatory.nameY);

  // The signatory's position title stays regular (like the template's
  // own signature block) — only the name above it is bold.
  const signatoryPosition = safeText(values.signatoryPosition);
  if (signatoryPosition) {
    let positionSize = size;
    while (
      positionSize > 8 &&
      measure(signatoryPosition, positionSize, false) >
        TEMPLATE.signatory.maxEnd - TEMPLATE.signatory.x
    ) {
      positionSize -= 0.5;
    }

    page.drawText(signatoryPosition, {
      x: TEMPLATE.signatory.x,
      y: TEMPLATE.signatory.positionY,
      size: positionSize,
      font,
    });
  }

  const pdfBytes = await pdfDoc.save();

  return new Blob([pdfBytes], {
    type: "application/pdf",
  });
}

// ---------------------------------------------------------------------------
// The downloaded file's name. Also stored with the certificate history row,
// so a later download carries the same name as the original.
// ---------------------------------------------------------------------------

export function cosFileName(fullName) {
  return `COS-${safeText(fullName)
    .replace(/[^a-z0-9_-]/gi, "_") || "contract"}.pdf`;
}

// ---------------------------------------------------------------------------
// Triggers a browser download for an already-built COS PDF Blob.
// ---------------------------------------------------------------------------

export function downloadCOS(blob, fullName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = cosFileName(fullName);

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}
