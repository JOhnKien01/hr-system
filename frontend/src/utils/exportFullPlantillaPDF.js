import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { fullPlantillaRowValues } from "./exportFullPlantillaXLSX.js";
import { toWinAnsi } from "./exportTemplatePDF.js";
import { formatDisplayDate } from "./date.js";

// Full Plantilla Employee Data PDF: the same table as the new
// FULL_DATA_INFO.xlsx workbook — the template's grouped headers (three rows)
// over one row per employee in columns A-AL. The sheet is 38 columns wide, so
// the report is drawn as A4 landscape pages with the header repeated on each
// page, the cells centred, and the suspension total written as months and
// days. Every value comes from the workbook's own row builder, so the PDF and
// the XLSX cannot drift apart.

const TITLE = "FULL PLANTILLA EMPLOYEE DATA";

const PAGE = { width: 841.89, height: 595.28 };
const MARGIN = { left: 14, right: 14, top: 14, bottom: 18 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

const HEADER_SIZE = 4;
const HEADER_LINE_HEIGHT = 4.8;
const DATA_SIZE = 4.0;
const DATA_LINE_HEIGHT = 4.8;
const PAD_X = 1.2;
const PAD_Y = 1.4;
const TITLE_SIZE = 10;
const TITLE_GAP = 5;
const SUBTITLE_SIZE = 6;
const FOOTER_SIZE = 6;
const FOOTER_SPACE = 12;

const COLORS = {
  navy: rgb(30 / 255, 58 / 255, 109 / 255),
  white: rgb(1, 1, 1),
  body: rgb(51 / 255, 51 / 255, 51 / 255),
  zebra: rgb(246 / 255, 248 / 255, 251 / 255),
  grid: rgb(201 / 255, 211 / 255, 224 / 255),
  muted: rgb(110 / 255, 118 / 255, 130 / 255),
};

// Column A -> AL widths from the template, used as the width proportions.
const COLUMN_WEIGHTS = [
  20.78, // A NUMBER
  ...Array(21).fill(30.78), // B-V plantilla / personal
  35.78, // W ELIGIBILITY
  ...Array(6).fill(30.78), // X-AC appointment / contact
  15.78, // AD START DATE
  15.78, // AE END DATE
  25.55, // AF TOTAL SUSPENSION IN MONTHS
  15.78, // AG REMARKS
  ...Array(5).fill(20.78), // AH-AL LEAVE RECORDS
];

const COLUMN_COUNT = COLUMN_WEIGHTS.length;

const cell = (text, colStart, colEnd, rowStart, rowEnd) => ({
  text,
  colStart,
  colEnd,
  rowStart,
  rowEnd,
});

// The template's three grouped header rows (rows 8-10 of the sheet), with
// the merged columns as the template merges them.
function headerLayout(year = new Date().getFullYear()) {
  const singles = [
    [1, "PLANTILLA ITEM NUMBER"],
    [2, "POSITION TITLE"],
    [3, "SG"],
    [4, "STEP"],
    [5, "CODE"],
    [6, "TYPE"],
    [7, "LEVEL"],
    [8, "P/P/A ATTRIBUTION"],
    [9, "OPERATING UNIT"],
    [10, "PLACE OF ASSIGNMENT"],
    [11, "Full Name"],
    [12, "Last Name"],
    [13, "First Name"],
    [14, "Middle Name"],
    [15, "Maiden Name"],
    [16, "Sex"],
    [17, "Date of Birth"],
    [18, "Birthplace"],
    [19, "Civil Status"],
    [20, "Citizenship"],
    [21, "TIN"],
    [22, "Eligibility"],
    [23, "Original Appointment"],
    [24, "Last Promotion"],
    [25, "Employment Status"],
    [26, "EMAIL ADDRESS"],
    [27, "MOBILE NUMBER"],
    [28, "RESIDENTIAL ADDRESS"],
    [29, "START DATE"],
    [30, "END DATE"],
    [31, "TOTAL SUSPENSION IN MONTHS"],
    [32, "REMARKS"],
    [35, "FL/ML"],
    [36, "SPL"],
    [37, "WELLNESS LEAVE"],
  ];

  return [
    cell("NUMBER", 0, 0, 0, 1),
    cell("PLANTILLA INFORMATION", 1, 10, 0, 0),
    cell("PERSONAL INFORMATION", 11, 22, 0, 0),
    cell("APPOINTMENT INFORMATION", 23, 25, 0, 1),
    cell("CONTACT INFORMATION", 26, 28, 0, 1),
    cell("SUSPENSION RECORDS", 29, 32, 0, 1),
    cell("LEAVE RECORDS", 33, 37, 0, 0),
    cell("AREA", 5, 6, 1, 1),
    cell("NAME OF INCUMBENT", 11, 15, 1, 1),
    cell("VACATION LEAVE", 33, 33, 1, 2),
    cell("SICK LEAVE", 34, 34, 1, 2),
    cell(String(year), 35, 37, 1, 1),
    ...singles.map(([col, text]) => cell(text, col, col, 2, 2)),
  ];
}

// Splits `text` into lines that fit `maxWidth`. Words stay whole when they
// can; a word that cannot fit alone first breaks at its own punctuation
// (hyphen, slash, e-mail dots), and only then by characters.
function wrapText(text, maxWidth, font, size) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const lines = [];
  let line = "";

  for (const word of words) {
    const atoms = word.match(/[^/_.@\-]+[/_.@\-]?/g) || [word];

    for (const [atomIndex, atom] of atoms.entries()) {
      const joiner = atomIndex === 0 && line ? " " : "";
      const candidate = line + joiner + atom;

      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }

      if (line) {
        lines.push(line);
        line = "";
      }

      if (font.widthOfTextAtSize(atom, size) <= maxWidth) {
        line = atom;
        continue;
      }

      let chunk = "";
      for (const char of atom) {
        if (chunk && font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      line = chunk;
    }
  }

  if (line) lines.push(line);
  return lines;
}

// Column widths: the template's proportions, widened just enough that every
// header word fits its column, with the extra taken from the wide columns.
function computeWidths(headerCells, boldFont) {
  const minWidths = COLUMN_WEIGHTS.map(() => 0);

  for (const item of headerCells) {
    if (item.colStart !== item.colEnd) continue;
    const longestWord = Math.max(
      ...String(item.text)
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => boldFont.widthOfTextAtSize(word, HEADER_SIZE)),
    );
    const need = longestWord + 2 * PAD_X + 0.8;
    minWidths[item.colStart] = Math.max(minWidths[item.colStart], need);
  }

  const minTotal = minWidths.reduce((sum, width) => sum + width, 0);
  if (minTotal >= CONTENT_WIDTH) {
    const scale = CONTENT_WIDTH / minTotal;
    return minWidths.map((width) => width * scale);
  }

  const weightTotal = COLUMN_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  let widths = COLUMN_WEIGHTS.map((weight) => (weight / weightTotal) * CONTENT_WIDTH);

  for (let pass = 0; pass < 20; pass += 1) {
    const deficit = widths.reduce(
      (sum, width, col) => sum + Math.max(0, minWidths[col] - width),
      0,
    );
    if (deficit < 0.001) break;

    const surplus = widths.map((width, col) => Math.max(0, width - minWidths[col]));
    const totalSurplus = surplus.reduce((sum, value) => sum + value, 0);
    if (totalSurplus <= 0.001) break;

    widths = widths.map(
      (width, col) =>
        Math.max(minWidths[col], width) - (surplus[col] / totalSurplus) * deficit,
    );
  }

  const sum = widths.reduce((total, width) => total + width, 0);
  return sum === CONTENT_WIDTH
    ? widths
    : widths.map((width) => (width * CONTENT_WIDTH) / sum);
}

function spanWidth(widths, item) {
  let width = 0;
  for (let col = item.colStart; col <= item.colEnd; col += 1) width += widths[col];
  return width;
}

// Height of each of the three header rows: every cell must fit its wrapped
// lines, and a cell merged over several rows can stretch them when needed.
function headerRowHeights(headerCells, widths, boldFont) {
  const heights = [0, 0, 0];
  const needs = headerCells.map((item) => {
    const width = spanWidth(widths, item) - 2 * PAD_X;
    const lines = Math.max(1, wrapText(item.text, width, boldFont, HEADER_SIZE).length);
    return lines * HEADER_LINE_HEIGHT + 2 * PAD_Y + 0.4;
  });

  headerCells.forEach((item, index) => {
    if (item.rowStart === item.rowEnd) {
      heights[item.rowStart] = Math.max(heights[item.rowStart], needs[index]);
    }
  });

  headerCells.forEach((item, index) => {
    if (item.rowEnd > item.rowStart) {
      const covered = heights
        .slice(item.rowStart, item.rowEnd + 1)
        .reduce((sum, height) => sum + height, 0);
      if (needs[index] > covered) {
        heights[item.rowEnd] += needs[index] - covered;
      }
    }
  });

  return heights.map((height) => Math.max(height, 8));
}

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
};

export async function buildFullPlantillaPDF(
  employees = [],
  related = {},
  { onProgress = null } = {},
) {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(TITLE);
  pdfDoc.setSubject(TITLE);

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const headerCells = headerLayout();
  const widths = computeWidths(headerCells, boldFont);
  const xs = [MARGIN.left];
  widths.forEach((width) => xs.push(xs[xs.length - 1] + width));
  const headerHeights = headerRowHeights(headerCells, widths, boldFont);

  const pages = [];
  let page = null;
  let y = 0;

  const addPage = () => {
    page = pdfDoc.addPage([PAGE.width, PAGE.height]);
    pages.push(page);
    y = PAGE.height - MARGIN.top;
  };

  const drawCenteredLines = (
    target,
    lines,
    left,
    width,
    top,
    height,
    textFont,
    size,
    lineHeight,
    color,
  ) => {
    const centerY = top - height / 2;
    lines.forEach((line, index) => {
      const lineCenter = centerY + ((lines.length - 1) / 2 - index) * lineHeight;
      const baseline = lineCenter - size * 0.35;
      const textWidth = textFont.widthOfTextAtSize(line, size);
      target.drawText(line, {
        x: left + Math.max(0, (width - textWidth) / 2),
        y: baseline,
        size,
        font: textFont,
        color,
      });
    });
  };

  const drawTableHead = () => {
    const tops = [
      y,
      y - headerHeights[0],
      y - headerHeights[0] - headerHeights[1],
    ];

    for (const item of headerCells) {
      const left = xs[item.colStart];
      const right = xs[item.colEnd + 1];
      const cellTop = tops[item.rowStart];
      const cellBottom = tops[item.rowEnd] - headerHeights[item.rowEnd];
      const height = cellTop - cellBottom;
      const width = right - left;

      page.drawRectangle({
        x: left,
        y: cellBottom,
        width,
        height,
        color: COLORS.navy,
        borderColor: COLORS.white,
        borderWidth: 0.4,
      });

      drawCenteredLines(
        page,
        wrapText(item.text, width - 2 * PAD_X, boldFont, HEADER_SIZE),
        left,
        width,
        cellTop,
        height,
        boldFont,
        HEADER_SIZE,
        HEADER_LINE_HEIGHT,
        COLORS.white,
      );
    }

    y -= headerHeights[0] + headerHeights[1] + headerHeights[2];
  };

  const drawTitle = () => {
    const titleWidth = boldFont.widthOfTextAtSize(TITLE, TITLE_SIZE);
    page.drawText(TITLE, {
      x: MARGIN.left + (CONTENT_WIDTH - titleWidth) / 2,
      y: y - TITLE_SIZE,
      size: TITLE_SIZE,
      font: boldFont,
      color: COLORS.navy,
    });

    const count = employees.length;
    const subtitle = `${count} ${count === 1 ? "employee" : "employees"} · Generated ${formatDisplayDate(
      todayKey(),
    )}`;
    const subtitleWidth = italicFont.widthOfTextAtSize(subtitle, SUBTITLE_SIZE);
    page.drawText(subtitle, {
      x: MARGIN.left + (CONTENT_WIDTH - subtitleWidth) / 2,
      y: y - TITLE_SIZE - SUBTITLE_SIZE - 1.5,
      size: SUBTITLE_SIZE,
      font: italicFont,
      color: COLORS.muted,
    });

    y -= TITLE_SIZE + SUBTITLE_SIZE + 1.5 + TITLE_GAP;
  };

  const rows = employees.map((employee, index) =>
    fullPlantillaRowValues(employee, index, related).map((value) =>
      toWinAnsi(String(value ?? "")),
    ),
  );

  addPage();
  drawTitle();
  drawTableHead();

  rows.forEach((row, index) => {
    const wrapped = Array.from({ length: COLUMN_COUNT }, (_, col) =>
      wrapText(
        row[col] ?? "",
        widths[col] - 2 * PAD_X,
        font,
        DATA_SIZE,
      ),
    );
    const maxLines = Math.max(
      1,
      ...wrapped.map((lines) => Math.max(1, lines.length)),
    );
    const rowHeight = maxLines * DATA_LINE_HEIGHT + 2 * PAD_Y;

    if (y - rowHeight < MARGIN.bottom + FOOTER_SPACE) {
      addPage();
      drawTableHead();
    }

    const rowTop = y;
    const rowBottom = y - rowHeight;
    const fill = index % 2 === 1 ? COLORS.zebra : COLORS.white;

    for (let col = 0; col < COLUMN_COUNT; col += 1) {
      const left = xs[col];
      const width = widths[col];
      page.drawRectangle({
        x: left,
        y: rowBottom,
        width,
        height: rowHeight,
        color: fill,
        borderColor: COLORS.grid,
        borderWidth: 0.25,
      });

      const lines = wrapped[col];
      if (lines.length) {
        drawCenteredLines(
          page,
          lines,
          left,
          width,
          rowTop,
          rowHeight,
          font,
          DATA_SIZE,
          DATA_LINE_HEIGHT,
          COLORS.body,
        );
      }
    }

    y = rowBottom;
    onProgress?.(index + 1, employees.length);
  });

  const generated = `Generated ${formatDisplayDate(todayKey())}`;
  pages.forEach((current, index) => {
    current.drawText(generated, {
      x: MARGIN.left,
      y: 8,
      size: FOOTER_SIZE,
      font,
      color: COLORS.muted,
    });

    const label = `Page ${index + 1} of ${pages.length}`;
    const labelWidth = font.widthOfTextAtSize(label, FOOTER_SIZE);
    current.drawText(label, {
      x: PAGE.width - MARGIN.right - labelWidth,
      y: 8,
      size: FOOTER_SIZE,
      font,
      color: COLORS.muted,
    });
  });

  return pdfDoc.save();
}

export async function fullPlantillaPDFBlob(employees = [], related = {}, options = {}) {
  const bytes = await buildFullPlantillaPDF(employees, related, options);
  return new Blob([bytes], { type: "application/pdf" });
}
