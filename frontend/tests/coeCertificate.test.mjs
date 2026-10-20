import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";

import {
  ordinalSuffix,
  formatIssuedDate,
  computeCoeLayout,
  computeIssuedPositions,
  fitText,
  getPronoun,
  properCaseName,
  formatRequesterName,
  wrapText,
  withPhp,
  formatThousands,
  createCertificateValues,
} from "../src/utils/generateCOE.js";
import { layoutParagraph } from "../src/utils/certificateFlow.js";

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

  // Intro paragraph: the whole "THIS IS TO CERTIFY that …" block is drawn
  // as one flowing paragraph, so the sentence reflows around the name.
  assert.equal(layout.intro.x, 72.02);
  assert.equal(layout.intro.right, 523.4);
  assert.equal(layout.intro.y, 591.19);
  assert.equal(layout.intro.lineHeight, 13.8);
  assert.equal(layout.intro.maxLines, 3);
  // The cover erases the template's two static intro lines (591.19 / 577.39).
  assert.equal(layout.intro.cover.y, 573.5);
  assert.ok(layout.intro.cover.height >= 26);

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

test("the intro paragraph reflows around the name instead of a fixed slot", async () => {
  const widthOf = await realWidthOf();
  const measure = (text, size, bold) => widthOf(text, size);
  const layout = computeCoeLayout(widthOf);

  const words = [];
  const push = (text, bold, group = null) =>
    text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((word) => words.push({ text: word, bold, group }));

  push("THIS IS TO CERTIFY that", false);
  push("Ms. Evelyn Sapuy Dela Rosa", true, "blank");
  push("is an employee of the Department of Transportation", false);

  const { lines, size } = layoutParagraph(words, {
    x: layout.intro.x,
    right: layout.intro.right,
    size: 12,
    measure,
    maxLines: layout.intro.maxLines,
  });

  // The name is an inline word of the paragraph, not a separate slot: it
  // sits on the first line right after "that".
  const firstLine = lines[0].map((word) => word.text).join(" ");
  assert.ok(firstLine.startsWith("THIS IS TO CERTIFY that Ms. Evelyn"));
  assert.ok(firstLine.includes("is an employee"));

  // Every line stays inside the right margin.
  lines.forEach((line) => {
    const lineWidth = line.reduce(
      (sum, word, index) =>
        sum + widthOf(word.text, size) + (index ? widthOf(" ", size) : 0),
      0
    );
    assert.ok(layout.intro.x + lineWidth <= layout.intro.right + 1e-6);
  });

  // A long name pushes the rest of the sentence onto the next line
  // instead of overlapping it.
  const longWords = [];
  const pushLong = (text, bold, group = null) =>
    text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((word) => longWords.push({ text: word, bold, group }));

  pushLong("THIS IS TO CERTIFY that", false);
  pushLong(
    "Ms. Maria Bernadette Santiago y Dela Cruz-Santos",
    true,
    "blank"
  );
  pushLong("is an employee of the Department of Transportation", false);

  const long = layoutParagraph(longWords, {
    x: layout.intro.x,
    right: layout.intro.right,
    size: 12,
    measure,
    maxLines: layout.intro.maxLines,
  });

  assert.ok(long.lines.length > 1, "long name should wrap");
  assert.ok(long.size >= 8);
});

test("the paragraph wraps word by word — no glued phrases", async () => {
  const widthOf = await realWidthOf();
  const measure = (text, size) => widthOf(text, size);

  const words = [];
  const push = (text) =>
    text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((word) => words.push({ text: word, bold: false }));

  push("THIS IS TO CERTIFY that Mr. Juan Dela Cruz is an employee of the");
  push("Department of Transportation \u2013 CAR.");
  push("Below are the details of his employment:");

  const { lines } = layoutParagraph(words, {
    x: 72.02,
    right: 523.4,
    size: 12,
    measure,
  });

  // Every line is filled to the margin (within a word width) and the
  // break falls between words — nothing is glued, so "of" / "the" /
  // "Department" may land on different lines.
  lines.forEach((line) => {
    const text = line.map((word) => word.text).join(" ");
    const lineWidth = line.reduce(
      (sum, word, index) =>
        sum + widthOf(word.text, 12) + (index ? widthOf(" ", 12) : 0),
      0
    );
    assert.ok(lineWidth <= 523.4 - 72.02 + 1e-6, `overflow: ${text}`);
  });

  // The words are in reading order across the lines.
  assert.equal(
    lines.flat().map((word) => word.text).join(" "),
    words.map((word) => word.text).join(" ")
  );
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
