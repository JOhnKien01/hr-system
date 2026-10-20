// ---------------------------------------------------------------
// COE Certificate Generator — generateCOE.js
// Shared rendering path for live preview AND downloaded PDF.
// ---------------------------------------------------------------

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const TEMPLATE_URL = "/templates/coe-template.pdf";

// ---------------------------------------------------------------------------
// Template geometry — verified against coe-template.pdf content stream
// (A4: 595.32 x 841.92, no form fields, text runs extracted with positions).
// PDF origin is the BOTTOM-LEFT corner; all y values below are baselines.
// Every anchor names the template run it was measured from so positions can
// be re-verified against the original document.
// ---------------------------------------------------------------------------
const TEMPLATE = {
  size: { width: 595.32, height: 841.92 },

  // Name blank lies in the sentence gap: after "that " (run x=187.82) up
  // to the "is " run at x=451.06 — boundaries derived from measured text,
  // never a hardcoded blank x-coordinate (baseline y=591.19). `pad` keeps
  // a visible clearance from both sentence runs at max width.
  name: { y: 591.19, thatX: 187.82, thatText: "that ", isX: 451.06, pad: 3 },

  // Colon runs sit at x=288.1 on all seven label rows (labels start x=108);
  // right text margin = 595.32 - 72 ≈ 523.4.
  colon: { x: 288.1 },
  rightMargin: 523.4,

  // Row baselines (y values) — from template label rows.
  rowBaselines: {
    position: 522.2,
    salaryGrade: 508.4,
    basicSalary: 494.6,
    rata: 480.8,
    pera: 467.0,
    status: 453.2,
    period: 439.4,
  },

  // Requester paragraph: the template's static sentence carries no blank
  // ("request of for whatever" — the Word export collapsed it), so the
  // whole sentence is drawn from this origin, wrapped to the right margin.
  // Line 1 baseline y=397.97; line spacing matches the body's 13.8pt.
  requester: { x: 72.02, y: 397.97, lineHeight: 13.8 },

  // Pronoun slot: the template sentence is static — "Below are the details
  // of her employment:" (baseline y=577.39). Measured against the template
  // runs: "her" ink spans x=405.65…421.00, and "employment:" starts at
  // x=424.03 (pdf-lib: widthOf("her", 12) ≈ 15.3pt). Only the static word
  // "her" is covered — never "employment:" — and the derived pronoun is
  // redrawn on the sentence's own baseline, measured to fit the slot.
  pronoun: {
    x: 405.65, // first char origin of the static "her"
    y: 577.39, // static line-2 baseline (PDF bottom-left coordinates)
    end: 424.03, // first char origin of "employment:" — drawing stops here
    // White cover rect: 404.0 → 423.0 (catches the "h" left side bearing,
    // 1.4pt clear of the "of " run, 1pt clear of "employment:"), vertically
    // 574.3 → 588.2 covering the full glyph line box of "her".
    cover: { x: 404.0, y: 574.3, width: 19.0, height: 13.9 },
  },

  // Issuance line: static "Issued " (x=72.02) and "this" (run x=105.62,
  // ink ends 122.96) are the ONLY issuance words in the template — the
  // date tail (ordinal day, "day of <month>", "<year>.") is drawn by
  // buildCOE, chained after "this" at sentence size with real spaces.
  // Adjustable layout settings — spacing and size only, never the date.
  issued: {
    y: 356.57,
    thisX: 105.62,
    thisText: "this",
    fontSize: 12, // same size as the rest of the issuance sentence
    daySpace: 3, // visible space after "this" before the ordinal day
    componentSpace: 3, // horizontal spacing between day / month / year
  },

  // Signatory block x=72: bold name baseline 14pt above the position line
  // (285.3, one blank body line below the template's old signature anchor
  // 299.1, per request), position 271.5 where the static text was removed
  // from the template.
  signatory: { x: 72, nameY: 285.3, positionY: 271.5 },

  bodySize: 12,
  gap: 3,
};

// ---------------------------------------------------------------------------
// Utility functions
// ---------------------------------------------------------------------------

function safeText(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

// Base-14 fonts are WinAnsi: typographic quotes/dashes from the database
// would make pdf-lib throw and kill the whole download. Map them to ASCII.
const WIN_ANSI_REPLACEMENTS = {
  "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"',
  "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00A0": " ",
};

function toWinAnsi(text) {
  return safeText(text).replace(/[‘’“”–—…\u00A0]/g, (c) => WIN_ANSI_REPLACEMENTS[c] ?? c);
}

// Pronoun mapping based on the selected civil title / honorific.
// Used by buildCOE to render the correct possessive in the certificate
// introductory sentence ("Below are the details of his/her employment:").
// Rules:
//   Mr. → his
//   Ms. → her
//   Mrs. → her
// Fallback to "her" if the title is missing or unrecognized.
// The employee's database value is never modified — this is display-only.
export function getPronoun(namePrefix) {
  const prefix = (safeText(namePrefix) || "").toLowerCase().trim();
  if (prefix === "mr." || prefix === "mr") return "his";
  if (prefix === "ms." || prefix === "ms") return "her";
  if (prefix === "mrs." || prefix === "mrs") return "her";
  return "her"; // fallback
}

// ---------------------------------------------------------------------------
// DATE FORMATTING — "Issued this 19th day of October 2026."
// The static "day of" run is stripped from the template; the
// ordinal day, month and year are drawn after the static
// "this" run at sentence size, never as one standalone line.
// ---------------------------------------------------------------------------

// 1 → "1st", 2 → "2nd", 3 → "3rd", 4 → "4th", 11 → "11th", 21 → "21st"...
export function ordinalSuffix(day) {
  const n = Number(day);
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

// Splits a yyyy-mm-dd issuance date into the pieces that fill the template
// blanks: ordinal day, full month, four-digit year. Non-parseable or empty
// input falls back to the CURRENT LOCAL date at generation time.
export function formatIssuedDate(value) {
  const text = safeText(value);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T00:00:00`)
    : new Date();

  if (Number.isNaN(date.getTime())) {
    return formatIssuedDate("");
  }

  return {
    day: ordinalSuffix(date.getDate()),
    month: date.toLocaleDateString("en-US", { month: "long" }),
    year: String(date.getFullYear()),
  };
}

// ---------------------------------------------------------------------------
// LAYOUT — pure geometry so tests can verify every blank's
// position against the extracted template anchors.
// ---------------------------------------------------------------------------

// widthOf(text, size) → width in points (supplied from the embedded font).
export function computeCoeLayout(widthOf) {
  const size = TEMPLATE.bodySize;
  const after = (anchorX, anchorText) =>
    anchorX + widthOf(anchorText, size) + TEMPLATE.gap;

  return {
    // Name is CENTERED in the sentence gap (prefix + name as one string):
    // usable bounds = end of the static "that " run to the start of the
    // "is " run, each pulled in by `pad` so text never abuts either word.
    name: {
      start: TEMPLATE.name.thatX + widthOf(TEMPLATE.name.thatText, size) + TEMPLATE.name.pad,
      end: TEMPLATE.name.isX - TEMPLATE.name.pad,
      y: TEMPLATE.name.y,
    },

    // Shared x for all seven detail values: just after the colon at 288.1.
    valueX: after(TEMPLATE.colon.x, ":"),
    rows: Object.fromEntries(
      Object.entries(TEMPLATE.rowBaselines).map(([key, y]) => [
        key,
        { x: after(TEMPLATE.colon.x, ":"), y, maxEnd: TEMPLATE.rightMargin },
      ])
    ),

    // Requester paragraph origin — buildCOE wraps the full sentence here.
    requester: {
      x: TEMPLATE.requester.x,
      y: TEMPLATE.requester.y,
      maxEnd: TEMPLATE.rightMargin,
      lineHeight: TEMPLATE.requester.lineHeight,
    },

    issued: {
      y: TEMPLATE.issued.y,
      fontSize: TEMPLATE.issued.fontSize,
      // The day starts a visible gap after the static "this" run; the
      // "day of" + month + year tail is chained in computeIssuedPositions.
      day: {
        x:
          TEMPLATE.issued.thisX +
          widthOf(TEMPLATE.issued.thisText, TEMPLATE.issued.fontSize) +
          TEMPLATE.issued.daySpace,
        y: TEMPLATE.issued.y,
      },
    },

    signatory: {
      name: {
        x: TEMPLATE.signatory.x,
        y: TEMPLATE.signatory.nameY,
        maxEnd: TEMPLATE.rightMargin,
      },
      position: {
        x: TEMPLATE.signatory.x,
        y: TEMPLATE.signatory.positionY,
        maxEnd: TEMPLATE.rightMargin,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// ISSUANCE-DATE POSITIONING — pure, for tests
// ---------------------------------------------------------------------------

// Positions the three issuance-date pieces after the static "this" run:
// ordinal day, "day of"+month, and year+period — each spaced by the
// TEMPLATE.issued layout settings, all at the sentence font size.
// Pure so tests can prove the gaps; the date itself stays in the caller.
export function computeIssuedPositions(parts, widthOf) {
  const cfg = TEMPLATE.issued;
  const size = cfg.fontSize;
  const dayX =
    cfg.thisX + widthOf(cfg.thisText, size) + cfg.daySpace;
  const mid = `day of ${parts.month}`;
  const midX = dayX + widthOf(parts.day, size) + cfg.componentSpace;
  const yearX = midX + widthOf(mid, size) + cfg.componentSpace;

  return {
    size,
    y: cfg.y,
    day: { x: dayX, text: parts.day },
    mid: { x: midX, text: mid },
    year: { x: yearX, text: `${parts.year}.` },
  };
}

// ---------------------------------------------------------------------------
// CENTERS text inside [start, end], shrinking/ellipsize to fit first.
// Returns { x, size, text } — used for the name blank on the sentence line.
// ---------------------------------------------------------------------------

export function centerIn(text, start, end, widthOf, size = TEMPLATE.bodySize, minSize = 8) {
  const fit = fitText(text, end - start, size, widthOf, minSize);
  const x = start + (end - start - widthOf(fit.text, fit.size)) / 2;
  return { ...fit, x };
}

// ---------------------------------------------------------------------------
// SINGLE-LINE FIT: shrink from `size` to `minSize`, then ellipsize.
// (Rows are 13.8pt apart — wrapping would overlap the next line.)
// Returns { text, size }.
// ---------------------------------------------------------------------------

export function fitText(text, maxWidth, size, widthOf, minSize = 8) {
  const value = toWinAnsi(text);
  if (widthOf(value, size) <= maxWidth) return { text: value, size };

  for (let s = size - 0.5; s >= minSize; s -= 0.5) {
    if (widthOf(value, s) <= maxWidth) return { text: value, size: s };
  }

  let trimmed = value;
  while (
    trimmed.length > 1 &&
    widthOf(`${trimmed}…`, minSize) > maxWidth
  ) {
    trimmed = trimmed.slice(0, -1);
  }

  return { text: `${trimmed}…`, size: minSize };
}

// ---------------------------------------------------------------------------
// GREEDY WORD WRAP — pure, for tests
// ---------------------------------------------------------------------------

// Greedy single-space word wrap using real measured widths. One line per
// returned string; a single oversized token is kept whole (never silently
// truncated — the paragraph must read exactly as written).
export function wrapText(text, maxWidth, widthOf, size) {
  const words = safeText(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && widthOf(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  return lines;
}

// ---------------------------------------------------------------------------
// VALUE FORMATTING — name casing, currency prefix
// ---------------------------------------------------------------------------

// Words-only casing pass used by properCaseName below.
function titleCaseWords(name) {
  const value = safeText(name);
  const letters = value.replace(/[^A-Za-z]/g, "");
  if (!letters) return value;

  const isUniformCase =
    letters === letters.toUpperCase() || letters === letters.toLowerCase();
  if (!isUniformCase) return value;

  return value
    .toLowerCase()
    .replace(/(^|[\s'\u2019.-])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

// Display-only name casing: uniform-case (ALL CAPS / all lower) values
// are title-cased word by word; mixed-case formatting like "Dela Rosa"
// or "O'Connor" stays exactly as stored, and the database value is never
// modified. Roman-numeral grade suffixes survive the re-casing —
// "ASSISTANT II" must not become "Assistant Ii".
export function properCaseName(name) {
  const value = titleCaseWords(name);
  // Mixed-case values pass through untouched — no rewriting of any kind.
  if (value === safeText(name)) return value;
  return value
    // Roman-numeral grade suffixes keep their capitals: "ASSISTANT II",
    // never "Assistant Ii".
    .replace(/\b(ii|iii|iv|vi|vii|viii|ix|xi|xii)\b/gi, (m) => m.toUpperCase())
    // Mid-sentence conjunctions/prepositions read lowercase ("Officer and
    // Concurrent"); the first and last words always keep their capital.
    .replace(
      /(\S) (A|An|And|At|For|In|Of|On|Or|The|To|With) (?=\S)/g,
      (_, prev, word) => `${prev} ${word.toLowerCase()} `
    );
}

// Requester display: the surname (title-cased for display only) preceded
// by the form's civil title — added once, skipped when the field already
// carries its own title.
export function formatRequesterName(namePrefix, requester) {
  const name = properCaseName(requester);
  const prefix = safeText(namePrefix);
  if (!prefix || !name) return name;
  if (/^(mr|mrs|ms)\.?\s/i.test(name)) return name;
  return `${prefix} ${name}`;
}

// "Php" prefix for compensation amounts. Blank, non-numeric and already
// prefixed (Php/PHP, any case) values pass through untouched — this keeps
// RATA's "-" default from ever becoming "Php -".
export function withPhp(value) {
  const amount = safeText(value);
  if (!amount) return "";
  if (/^php(?=[\s\d.])/i.test(amount)) return amount;
  if (!/\d/.test(amount)) return amount;
  return `Php ${amount}`;
}

// Thousands separators for the basic salary display: "45000" → "45,000",
// "45000.5" → "45,000.5". The decimal part is kept exactly as typed;
// only plain numeric strings are reformatted — blank, "-", letters or
// anything else passes through exactly as given (DB value never touched).
export function formatThousands(value) {
  const text = safeText(value);
  const match = text.replace(/,/g, "").match(/^(\d+)(\.\d*)?$/);
  if (!match) return value;
  return match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (match[2] ?? "");
}

// ---------------------------------------------------------------------------
// VALUE SHAPE — the modal's form state must carry every
// editable field into buildCOE; blanking them would print
// an empty certificate.
// ---------------------------------------------------------------------------

const CERTIFICATE_FIELDS = [
  "namePrefix", "fullName", "position", "salaryGrade",
  "basicSalary", "rata", "pera", "employmentStatus", "employmentPeriod",
  "requester", "issuedDate", "signatoryName", "signatoryPosition",
];

export function createCertificateValues(initial = {}) {
  return Object.fromEntries(
    CERTIFICATE_FIELDS.map((key) => [key, safeText(initial?.[key])])
  );
}

// ---------------------------------------------------------------------------
// PDF BUILD — shared by the live preview AND the download
// (single rendering path; both get identical output).
// ---------------------------------------------------------------------------

export async function buildCOE(employee) {
  if (!employee) {
    throw new Error("Employee information is missing.");
  }

  // Load the original DOTr COE PDF template.
  const response = await fetch(TEMPLATE_URL);

  if (!response.ok) {
    throw new Error(
      `Could not load the COE PDF template (HTTP ${response.status}).`
    );
  }

  const existingPdfBytes = await response.arrayBuffer();

  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const page = pdfDoc.getPages()[0];

  pdfDoc.setTitle("CERTIFICATE OF EMPLOYMENT");
  pdfDoc.setSubject("Certificate of Employment");

  // Times matches the template body font (F1 = TimesNewRoman subset);
  // bold (F2-equivalent) draws the signatory name.
  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const boldFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const widthOf = (text, size) => font.widthOfTextAtSize(text, size);
  const layout = computeCoeLayout(widthOf);

  // Writes `text` at placement {x, y, maxEnd}, shrunk/truncated to fit
  // its blank. Empty values are skipped (blank, per the missing-data rule).
  const put = (text, placement, drawFont = font) => {
    const value = safeText(text);
    if (!value) return;

    const { text: fitted, size } = fitText(
      value,
      placement.maxEnd - placement.x,
      TEMPLATE.bodySize,
      (t, s) => drawFont.widthOfTextAtSize(t, s)
    );

    page.drawText(fitted, {
      x: placement.x,
      y: placement.y,
      size,
      font: drawFont,
    });
  };

  // 1. Employee name — civil-title prefix + name, CENTERED on the blank
  // line after "THIS IS TO CERTIFY that", drawn BOLD. Measured with the
  // bold metrics (wider than regular) so centering and the blank's
  // clearance stay exact.
  const nameText = [safeText(employee.namePrefix), properCaseName(employee.fullName)]
    .filter(Boolean)
    .join(" ");

  const namePlaced = centerIn(
    nameText,
    layout.name.start,
    layout.name.end,
    (text, size) => boldFont.widthOfTextAtSize(text, size)
  );

  if (namePlaced.text) {
    page.drawText(namePlaced.text, {
      x: namePlaced.x,
      y: layout.name.y,
      size: namePlaced.size,
      font: boldFont,
    });
  }

  // 2. Seven employment detail rows — value after each colon. Present
  // Position is title-cased for display only (DB/modal value untouched);
  // fitText still shrinks long titles inside the right margin.
  put(properCaseName(employee.position), layout.rows.position);
  put(employee.salaryGrade, layout.rows.salaryGrade);
  // Basic salary grouped with thousands separators for display.
  put(withPhp(formatThousands(employee.basicSalary)), layout.rows.basicSalary);
  put(employee.rata, layout.rows.rata);
  put(withPhp(employee.pera), layout.rows.pera);
  put(employee.employmentStatus, layout.rows.status);
  put(employee.employmentPeriod, layout.rows.period);

  // 3. Requester paragraph — the static sentence was stripped from the
  // template (its blank collapsed in the Word export), so the full
  // sentence is drawn with the name inline, wrapped inside the margins.
  const requesterName = formatRequesterName(
    employee.namePrefix,
    employee.requester
  );
  const requesterParagraph = [
    "This certification is being issued upon the request of",
    requesterName,
    "for whatever legal intents and/or purposes it may serve.",
  ]
    .filter(Boolean)
    .join(" ");

  wrapText(
    requesterParagraph,
    layout.requester.maxEnd - layout.requester.x,
    widthOf,
    TEMPLATE.bodySize
  ).forEach((lineText, index) => {
    page.drawText(lineText, {
      x: layout.requester.x,
      y: layout.requester.y - index * layout.requester.lineHeight,
      size: TEMPLATE.bodySize,
      font,
    });
  });

  // 4. Issuance date — the template's static line ends at "Issued this";
  // everything after it (ordinal day, "day of <month>", "<year>.") is
  // drawn exactly once here, chained after the static "this" run on the
  // sentence's own baseline and font size. formatIssuedDate guarantees
  // valid parts (empty/garbled input → current date), so positions are
  // always defined and land inside the page (worst-case chain ends well
  // before the 523.4 right margin).
  const issuedParts = formatIssuedDate(employee.issuedDate);
  const issuedPos = computeIssuedPositions(issuedParts, widthOf);

  [issuedPos.day, issuedPos.mid, issuedPos.year].forEach((piece) => {
    page.drawText(piece.text, {
      x: piece.x,
      y: issuedPos.y,
      size: issuedPos.size,
      font,
    });
  });

  // 5. Pronoun — the template sentence carries static "her" in "Below are
  // the details of her employment:". Cover ONLY that word with a white
  // rect (measured slot, never reaching "employment:"), then draw the
  // pronoun derived from the selected title, measured to fit the slot so
  // the static sentence stays complete and nothing overflows right.
  const pronoun = getPronoun(employee.namePrefix);
  const p = TEMPLATE.pronoun;

  page.drawRectangle({
    x: p.cover.x,
    y: p.cover.y,
    width: p.cover.width,
    height: p.cover.height,
    color: rgb(1, 1, 1), // white — erases only the static "her"
  });

  const pronounPlaced = fitText(
    pronoun,
    p.end - p.x - 1, // 1pt clearance before "employment:"
    TEMPLATE.bodySize,
    widthOf
  );

  page.drawText(pronounPlaced.text, {
    x: p.x,
    y: p.y,
    size: pronounPlaced.size,
    font,
  });

  // 6. Signatory — bold name above, editable position below (the template's
  // static position text was stripped so nothing prints twice).
  put(employee.signatoryName, layout.signatory.name, boldFont);
  put(employee.signatoryPosition, layout.signatory.position);

  const pdfBytes = await pdfDoc.save();

  return new Blob([pdfBytes], {
    type: "application/pdf",
  });
}

// ---------------------------------------------------------------------------
// Triggers a browser download for an already-built COE PDF Blob.
// ---------------------------------------------------------------------------

export function downloadCOE(blob, fullName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `COE-${safeText(fullName)
    .replace(/[^a-z0-9_-]/gi, "_") || "employee"}.pdf`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}