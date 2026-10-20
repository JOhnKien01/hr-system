import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";

import {
  ordinalSuffix,
  formatIssuedDate,
  computeCoeLayout,
  computeIssuedPositions,
  fitText,
  centerIn,
  getPronoun,
  properCaseName,
  formatRequesterName,
  wrapText,
  withPhp,
  formatThousands,
  createCertificateValues,
} from "../src/utils/generateCOE.js";

// Stub width model: 0.5em average glyph — deterministic, font-independent.
const widthOf = (text, size) => String(text).length * size * 0.5;

// Real Times-Roman metrics (the font buildCOE draws with) — used where the
// template's blanks are only a few points wider than the text itself.
async function realWidthOf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  return (text, size) => font.widthOfTextAtSize(text, size);
}

test("ordinalSuffix returns correct English ordinals for days 1-31", () => {
  const expected = {
    1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th", 6: "6th", 7: "7th",
    8: "8th", 9: "9th", 10: "10th", 11: "11th", 12: "12th", 13: "13th",
    14: "14th", 15: "15th", 16: "16th", 17: "17th", 18: "18th", 19: "19th",
    20: "20th", 21: "21st", 22: "22nd", 23: "23rd", 24: "24th",
    25: "25th", 26: "26th", 27: "27th", 28: "28th", 29: "29th",
    30: "30th", 31: "31st",
  };

  for (const [day, suffix] of Object.entries(expected)) {
    assert.equal(ordinalSuffix(Number(day)), suffix, `day ${day}`);
  }
});

test("formatIssuedDate splits a yyyy-mm-dd date into ordinal day, month, year", () => {
  assert.deepEqual(formatIssuedDate("2026-06-15"), {
    day: "15th",
    month: "June",
    year: "2026",
  });

  assert.deepEqual(formatIssuedDate("2026-06-01"), {
    day: "1st",
    month: "June",
    year: "2026",
  });

  assert.deepEqual(formatIssuedDate("2026-01-02"), {
    day: "2nd",
    month: "January",
    year: "2026",
  });
});

test("formatIssuedDate falls back to the current local date when empty", () => {
  const now = new Date();
  const parts = formatIssuedDate("");

  assert.equal(parts.year, String(now.getFullYear()));
  assert.equal(parts.month, now.toLocaleDateString("en-US", { month: "long" }));
  assert.equal(parts.day, ordinalSuffix(now.getDate()));
});

test("computeCoeLayout places values in the current template's blanks", async () => {
  const widthOf = await realWidthOf();
  const layout = computeCoeLayout(widthOf);

  // Name blank is derived from the sentence: after "that " (x=187.82 +
  // its measured width) up to the "is " run at x=451.06 — no hardcoded
  // blank x-coordinate. Both bounds pull in by the 3pt clearance pad so
  // long names never abut "that" or "is". The combined prefix + name is
  // CENTERED inside them.
  const thatEnd = 187.82 + widthOf("that ", 12);
  assert.ok(Math.abs(layout.name.start - (thatEnd + 3)) < 1e-6);
  assert.equal(layout.name.end, 451.06 - 3);
  assert.equal(layout.name.y, 591.19);
  const centered = centerIn(
    "Ms. Evelyn Sapuy Dela Rosa", layout.name.start, layout.name.end, widthOf
  );
  assert.ok(centered.x >= layout.name.start);
  assert.ok(
    centered.x + widthOf(centered.text, centered.size) <= layout.name.end
  );

  // Detail values: after the colon at 288.1, inside the right margin 523.
  assert.ok(layout.valueX >= 288.1 + widthOf(":", 12));
  assert.ok(layout.valueX + widthOf("Supervising Administrative Officer", 12) <= 523.4);

  // Row baselines must match the template's seven label rows exactly.
  assert.deepEqual(
    [layout.rows.position.y, layout.rows.salaryGrade.y, layout.rows.basicSalary.y,
     layout.rows.rata.y, layout.rows.pera.y, layout.rows.status.y, layout.rows.period.y],
    [522.2, 508.4, 494.6, 480.8, 467.0, 453.2, 439.4]
  );

  // Requester paragraph: the template's static sentence carries no blank
  // ("request of for whatever" — the Word export collapsed it), so the
  // whole sentence is drawn from the left margin, wrapped to the right.
  assert.equal(layout.requester.x, 72.02);
  assert.equal(layout.requester.maxEnd, 523.4);
  assert.equal(layout.requester.y, 397.97);
  assert.equal(layout.requester.lineHeight, 13.8);

  // Issued line: the day starts a visible gap after "this" (ends
  // 105.62 + its width) — "day of" is drawn after it, not static.
  assert.ok(layout.issued.day.x >= 105.62 + widthOf("this", 12) + 3 - 1e-6);
  assert.equal(layout.issued.day.y, 356.57);
  assert.equal(layout.issued.fontSize, 12);

  // Signatory: bold name on the line above, position below it (x=72) —
  // one blank body line (13.8pt) below the template's old anchors
  // (299.1 / 285.3) so a space opens under the issuance line.
  assert.equal(layout.signatory.name.x, 72);
  assert.equal(layout.signatory.name.y, 285.3);
  assert.equal(layout.signatory.position.x, 72);
  assert.equal(layout.signatory.position.y, 271.5);
  assert.equal(layout.signatory.position.maxEnd, 523.4);
});

test("computeIssuedPositions spaces day, month and year at sentence size", async () => {
  const widthOf = await realWidthOf();
  const pos = computeIssuedPositions({ day: "19th", month: "October", year: "2026" }, widthOf);

  // Same font size and baseline as the rest of the issuance sentence:
  // the ordinal suffix is one string, never a shrunk superscript.
  assert.equal(pos.size, 12);
  assert.equal(pos.y, 356.57);
  assert.equal(pos.day.text, "19th");

  // Visible space after "this" (static run at 105.62) before the day.
  assert.ok(pos.day.x >= 105.62 + widthOf("this", 12) + 3 - 1e-6);
  // Components flow left-to-right with the configured spacing between them.
  assert.ok(pos.mid.x >= pos.day.x + widthOf("19th", 12) + 3 - 1e-6);
  assert.equal(pos.mid.text, "day of October");
  assert.ok(pos.year.x >= pos.mid.x + widthOf(pos.mid.text, 12) + 3 - 1e-6);
  assert.equal(pos.year.text, "2026.");
  // The whole tail stays well inside the page's right margin.
  assert.ok(pos.year.x + widthOf(pos.year.text, 12) <= 523.4);

  // Worst case: long ordinal + long month, chain must not collide.
  const p2 = computeIssuedPositions({ day: "31st", month: "September", year: "2026" }, widthOf);
  assert.ok(p2.mid.x >= p2.day.x + widthOf("31st", 12) + 3 - 1e-6);
  assert.ok(p2.year.x >= p2.mid.x + widthOf(p2.mid.text, 12) + 3 - 1e-6);
  assert.ok(p2.year.x + widthOf(p2.year.text, 12) <= 523.4);
});

test("name stays centered inside the blank for every title and name length", async () => {
  const widthOf = await realWidthOf();
  const { start, end } = computeCoeLayout(widthOf).name;

  // Short, medium and long names across all three civil titles: the drawn
  // midpoint must equal the blank line's midpoint, always inside the rect.
  for (const title of ["Mr.", "Mrs.", "Ms."]) {
    for (const name of [
      "Juan Dela Cruz",
      "Evelyn Sapuy Dela Rosa",
      "Maria Bernadette Santiago",
    ]) {
      const text = `${title} ${properCaseName(name)}`;
      const placed = centerIn(text, start, end, widthOf);
      const w = widthOf(placed.text, placed.size);

      assert.ok(
        Math.abs(placed.x + w / 2 - (start + end) / 2) < 1e-6,
        `not centered: ${text}`
      );
      assert.ok(placed.x >= start, `touches "that ": ${text}`);
      assert.ok(placed.x + w <= end, `touches "is ": ${text}`);
    }
  }

  // Overlong name: shrinks (then ellipsizes if needed), still centered,
  // still inside the blank — never overlapping the sentence runs.
  const long = centerIn(
    "Ms. Maria Bernadette Santiago y Dela Cruz-Santos",
    start, end, widthOf
  );
  const longWidth = widthOf(long.text, long.size);
  assert.ok(long.size < 12);
  assert.ok(
    Math.abs(long.x + longWidth / 2 - (start + end) / 2) < 1e-6
  );
  assert.ok(long.x >= start && long.x + longWidth <= end);
});

test("getPronoun maps the selected honorific to his/her", () => {
  assert.equal(getPronoun("Mr."), "his");
  assert.equal(getPronoun("Ms."), "her");
  assert.equal(getPronoun("Mrs."), "her");
  // Tolerates dotless/case-variant input; falls back to "her", never
  // hardcodes a pronoun per call site.
  assert.equal(getPronoun("mr"), "his");
  assert.equal(getPronoun("  MS.  "), "her");
  assert.equal(getPronoun(""), "her");
});

test("pronoun slot fits both pronouns at body size without touching static text", async () => {
  const widthOf = await realWidthOf();
  // The measured slot runs from the static "her" origin to the origin of
  // "employment:"; both pronouns fit at 12pt with clearance, so no wrap or
  // shrink is ever triggered and the sentence stays complete.
  const slotWidth = 424.03 - 405.65;
  for (const word of ["his", "her"]) {
    assert.ok(widthOf(word, 12) < slotWidth - 1, `${word} overflows the slot`);
  }
});

test("properCaseName fixes uniform-case names and preserves proper casing", () => {
  assert.equal(properCaseName("EVELYN SAPUY DELA ROSA"), "Evelyn Sapuy Dela Rosa");
  assert.equal(properCaseName("DELA ROSA"), "Dela Rosa");
  assert.equal(properCaseName("evelyn sapuy dela rosa"), "Evelyn Sapuy Dela Rosa");
  assert.equal(properCaseName("O'CONNOR"), "O'Connor");

  // Mixed case already — leave the stored formatting untouched.
  assert.equal(properCaseName("Evelyn Sapuy Dela Rosa"), "Evelyn Sapuy Dela Rosa");
  assert.equal(properCaseName("Dela Rosa"), "Dela Rosa");
  assert.equal(properCaseName(""), "");

  // ALL-CAPS position titles: title case for display, but Roman-numeral
  // grade suffixes and mixed-case acronyms stay intact.
  assert.equal(
    properCaseName("SUPERVISING TRANSPORTATION DEVELOPMENT OFFICER"),
    "Supervising Transportation Development Officer"
  );
  assert.equal(
    properCaseName("ADMINISTRATIVE ASSISTANT II"),
    "Administrative Assistant II"
  );
  assert.equal(properCaseName("MUNICIPAL PLANNER IV"), "Municipal Planner IV");
  assert.equal(properCaseName("HRMS Chief"), "HRMS Chief");

  // Mid-sentence conjunctions/prepositions stay lowercase; first and last
  // words always keep their capital.
  assert.equal(
    properCaseName("CHIEF ADMINISTRATIVE OFFICER AND CONCURRENT REGIONAL DIRECTOR IV"),
    "Chief Administrative Officer and Concurrent Regional Director IV"
  );
  assert.equal(properCaseName("HEAD, RECORDS AND ARCHIVE SECTION"), "Head, Records and Archive Section");
});

test("formatRequesterName title-cases the surname and adds the civil title once", () => {
  // Stored surname, display-only title case; DB value never changed.
  assert.equal(formatRequesterName("Ms.", "DELA ROSA"), "Ms. Dela Rosa");
  assert.equal(formatRequesterName("", "DELA ROSA"), "Dela Rosa");
  assert.equal(formatRequesterName("Mrs.", "DELA CRUZ-SANTOS"), "Mrs. Dela Cruz-Santos");

  // Mixed-case surnames preserved exactly as entered.
  assert.equal(formatRequesterName("Mr.", "Dela Rosa"), "Mr. Dela Rosa");

  // The field already carries a title — do not add a second one.
  assert.equal(formatRequesterName("Ms.", "Ms. Dela Rosa"), "Ms. Dela Rosa");
  assert.equal(formatRequesterName("Mr.", "Mrs. Dela Cruz"), "Mrs. Dela Cruz");

  // Blank pieces never produce stray words.
  assert.equal(formatRequesterName("Ms.", ""), "");
  assert.equal(formatRequesterName("", ""), "");
});

test("wrapText wraps the requester paragraph inside the margins", async () => {
  const widthOf = await realWidthOf();
  const max = 523.4 - 72.02;

  const para = "This certification is being issued upon the request of Ms. Dela Rosa for whatever legal intents and/or purposes it may serve.";
  const lines = wrapText(para, max, widthOf, 12);
  assert.ok(lines.length >= 2 && lines.length <= 3, `lines=${lines.length}`);
  assert.ok(lines.every((l) => widthOf(l, 12) <= max));
  assert.ok(lines[0].startsWith("This certification"));
  assert.ok(lines.join(" ").includes("Ms. Dela Rosa"));

  // Long surname: may add a line, still never exceeds the margin.
  const longPara = "This certification is being issued upon the request of Mrs. Maria Elena Bonifacio Dela Cruz-Santos for whatever legal intents and/or purposes it may serve.";
  const longLines = wrapText(longPara, max, widthOf, 12);
  assert.ok(longLines.length >= lines.length);
  assert.ok(longLines.every((l) => widthOf(l, 12) <= max));
  assert.ok(longLines.join(" ").includes("Mrs. Maria Elena Bonifacio Dela Cruz-Santos"));
});

test("withPhp prefixes only plain amounts and never duplicates Php/PHP", () => {
  assert.equal(withPhp(""), "");
  assert.equal(withPhp("30,000"), "Php 30,000");
  assert.equal(withPhp("30,000.00"), "Php 30,000.00");
  assert.equal(withPhp("Php 30,000"), "Php 30,000");
  assert.equal(withPhp("PHP 30,000"), "PHP 30,000");
  assert.equal(withPhp("php 30,000"), "php 30,000");
  assert.equal(withPhp("PHP30,000"), "PHP30,000");

  // Not an amount (RATA default "-") — never prefix.
  assert.equal(withPhp("-"), "-");
});

test("formatThousands groups the integer part and keeps decimals as typed", () => {
  assert.equal(formatThousands("45000"), "45,000");
  assert.equal(formatThousands("1234567"), "1,234,567");
  // Idempotent — an already-grouped value never doubles its commas.
  assert.equal(formatThousands("45,000"), "45,000");
  // Decimals preserved exactly as typed.
  assert.equal(formatThousands("45000.5"), "45,000.5");
  assert.equal(formatThousands("1234567.89"), "1,234,567.89");
  assert.equal(formatThousands("45,000.10"), "45,000.10");
  // Trailing dot kept so typing can continue.
  assert.equal(formatThousands("45000."), "45,000.");
  // Non-numeric values pass through untouched.
  assert.equal(formatThousands(""), "");
  assert.equal(formatThousands("-"), "-");
  assert.equal(formatThousands("abc"), "abc");
});

test("centerIn centers text in its blank and shrinks oversize text", () => {
  const start = 209.09;
  const end = 447.91;
  const max = end - start;

  // Short: centered at full size.
  const short = centerIn("Ms. Evelyn Sapuy Dela Rosa", start, end, widthOf);
  assert.equal(short.size, 12);
  assert.ok(
    Math.abs(
      short.x - (start + (max - widthOf(short.text, short.size)) / 2)
    ) < 1e-9
  );

  // Too long for the blank: shrinks until it fits, stays inside the blank.
  const long = centerIn(
    "Ms. Evelyn Sapuy Dela Rosa Juan Dela Cruz Maria Clara Santos Rivera",
    start, end, widthOf
  );
  assert.ok(long.size < 12);
  assert.ok(long.x >= start);
  assert.ok(long.x + widthOf(long.text, long.size) <= end);
});

test("createCertificateValues carries every editable field into the PDF values", () => {
  const values = createCertificateValues({
    namePrefix: "Ms.",
    fullName: "Juan Dela Cruz",
    position: "Administrative Assistant",
    salaryGrade: "12",
    basicSalary: "",
    rata: "-",
    pera: "Php 2,000",
    employmentStatus: "Permanent",
    employmentPeriod: "January 1, 2019 to Present",
    requester: "Dela Cruz",
    issuedDate: "2026-06-15",
    signatoryName: "CECILIO D. GALLARDO",
    signatoryPosition: "Chief, Human Resources Management Section",
  });

  assert.equal(values.namePrefix, "Ms.");
  assert.equal(values.fullName, "Juan Dela Cruz");
  assert.equal(values.position, "Administrative Assistant");
  assert.equal(values.salaryGrade, "12");
  assert.equal(values.basicSalary, "");
  assert.equal(values.rata, "-");
  assert.equal(values.pera, "Php 2,000");
  assert.equal(values.requester, "Dela Cruz");
  assert.equal(values.issuedDate, "2026-06-15");
  assert.equal(values.signatoryName, "CECILIO D. GALLARDO");
  assert.equal(
    values.signatoryPosition, "Chief, Human Resources Management Section"
  );

  // Missing keys normalize to empty strings, never undefined.
  assert.equal(createCertificateValues({}).fullName, "");
  assert.equal(createCertificateValues({}).namePrefix, "");
  assert.equal(createCertificateValues({}).signatoryName, "");
  assert.equal(createCertificateValues().issuedDate, "");
});

test("fitText keeps short text at full size, shrinks then ellipsizes long text", () => {
  const maxWidth = 100;

  // Short: unchanged at 12pt.
  assert.deepEqual(fitText("Clerk II", maxWidth, 12, widthOf), {
    text: "Clerk II",
    size: 12,
  });

  // Medium: shrinks to fit at min size 8 without cutting.
  const medium = fitText("Administrative Assistant", maxWidth, 12, widthOf);
  assert.equal(medium.text, "Administrative Assistant");
  assert.ok(medium.size < 12);
  assert.ok(widthOf(medium.text, medium.size) <= maxWidth);

  // Extremely long: must not exceed maxWidth even at min size, ends with ….
  const long = fitText(
    "Supervising Administrative Officer with an Extremely Long Title That Cannot Fit",
    maxWidth,
    12,
    widthOf
  );
  assert.ok(long.text.endsWith("…"));
  assert.equal(long.size, 8);
  assert.ok(widthOf(long.text, long.size) <= maxWidth);
});
