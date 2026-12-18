import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import {
  fullPlantillaGroups,
  fullPlantillaRowValues,
  organizationalUnitCodeText,
} from "./exportFullPlantillaXLSX.js";
import { toWinAnsi } from "./exportTemplatePDF.js";
import { formatDisplayDate } from "./date.js";

// Full Plantilla Employee Data PDF: the same table as the new
// FULL_DATA_INFO.xlsx workbook — the template's grouped headers (three rows)
// over one row per employee, grouped by organizational unit (unit-code row,
// then count + unit-name row). The CONTACT INFORMATION columns (email,
// mobile number, residential address) are left out of the PDF. The report is
// drawn as A4 landscape pages with the header repeated on each page, the
// cells centred, the cell text breaking long words to stay inside its column,
// and the suspension total written as months and days. Every value comes from
// the workbook's own row builder, so the PDF and the XLSX cannot drift apart.

const TITLE = "FULL PLANTILLA EMPLOYEE DATA";

const PAGE = { width: 841.89, height: 595.28 };
const MARGIN = { left: 14, right: 14, top: 14, bottom: 18 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

const HEADER_SIZE = 4;
const HEADER_LINE_HEIGHT = 4.8;
const GROUP_SIZE = 5.5;
const GROUP_HEIGHT = 11;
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
  groupFill: rgb(217 / 255, 226 / 255, 243 / 255),
  headerLight: rgb(224 / 255, 232 / 255, 245 / 255),
  black: rgb(0, 0, 0),
};

// Template widths used as the width proportions. The contact columns
// (AC-AE: email, mobile number, residential address) are omitted.
const COLUMN_WEIGHTS = [
  8.89, // A number
  20.78, // B TOTAL
  50.44, // C OFFICE / DIVISION
  ...Array(21).fill(30.78), // D-X plantilla / personal
  35.78, // Y ELIGIBILITY
  ...Array(3).fill(30.78), // Z-AB appointment
  15.78, // START DATE
  15.78, // END DATE
  25.55, // TOTAL SUSPENSION IN MONTHS
  15.78, // REMARKS
  ...Array(5).fill(20.78), // LEAVE RECORDS
];

const COLUMN_COUNT = COLUMN_WEIGHTS.length;

// Column indexes of the removed contact columns in the workbook row
// (A=0): AC, AD, AE.
const CONTACT_COLUMNS = new Set([28, 29, 30]);

const cell = (text, colStart, colEnd, rowStart, rowEnd) => ({
  text,
  colStart,
  colEnd,
  rowStart,
  rowEnd,
});

// The template's three grouped header rows (rows 8-10 of the sheet), with
// the merged columns as the template merges them.
function headerLayout(year = new Date().getFullYear(), total = 0) {
  const singles = [
    [3, "PLANTILLA ITEM NUMBER"],
    [4, "POSITION TITLE"],
    [5, "SG"],
    [6, "STEP"],
    [7, "CODE"],
    [8, "TYPE"],
    [9, "LEVEL"],
    [10, "P/P/A ATTRIBUTION"],
    [11, "OPERATING UNIT"],
    [12, "PLACE OF ASSIGNMENT"],
    [13, "Full Name"],
    [14, "Last Name"],
    [15, "First Name"],
    [16, "Middle Name"],
    [17, "Maiden Name"],
    [18, "Sex"],
    [19, "Date of Birth"],
    [20, "Birthplace"],
    [21, "Civil Status"],
    [22, "Citizenship"],
    [23, "TIN"],
    [24, "Eligibility"],
    [25, "Original Appointment"],
    [26, "Last Promotion"],
    [27, "Employment Status"],
    [28, "START DATE"],
    [29, "END DATE"],
    [30, "TOTAL SUSPENSION IN MONTHS"],
    [31, "REMARKS"],
    [34, "FL/ML"],
    [35, "SPL"],
    [36, "WELLNESS LEAVE"],
  ];

  return [
    cell("", 0, 0, 0, 2),
    cell("TOTAL", 1, 1, 0, 1),
    cell("OFFICE / DIVISION", 2, 2, 0, 2),
    cell("PLANTILLA INFORMATION", 3, 12, 0, 0),
    cell("PERSONAL INFORMATION", 13, 24, 0, 0),
    cell("APPOINTMENT INFORMATION", 25, 27, 0, 1),
    cell("SUSPENSION RECORDS", 28, 31, 0, 1),
    cell("LEAVE RECORDS", 32, 36, 0, 0),
    cell("AREA", 7, 8, 1, 1),
    cell("NAME OF INCUMBENT", 13, 17, 1, 1),
    cell("VACATION LEAVE", 32, 32, 1, 2),
    cell("SICK LEAVE", 33, 33, 1, 2),
    cell(String(year), 34, 36, 1, 1),
    cell(String(total), 1, 1, 2, 2),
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
function computeWidths(headerCells, boldFont, contentWidth = CONTENT_WIDTH, headerSize = HEADER_SIZE) {
  const minWidths = COLUMN_WEIGHTS.map(() => 0);

  for (const item of headerCells) {
    if (item.colStart !== item.colEnd) continue;
    const longestWord = Math.max(
      ...String(item.text)
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => boldFont.widthOfTextAtSize(word, headerSize)),
    );
    const need = longestWord + 2 * PAD_X + 0.8;
    minWidths[item.colStart] = Math.max(minWidths[item.colStart], need);
  }

  const minTotal = minWidths.reduce((sum, width) => sum + width, 0);
  if (minTotal >= contentWidth) {
    const scale = contentWidth / minTotal;
    return minWidths.map((width) => width * scale);
  }

  const weightTotal = COLUMN_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  let widths = COLUMN_WEIGHTS.map((weight) => (weight / weightTotal) * contentWidth);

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
  return sum === contentWidth
    ? widths
    : widths.map((width) => (width * contentWidth) / sum);
}

function spanWidth(widths, item) {
  let width = 0;
  for (let col = item.colStart; col <= item.colEnd; col += 1) width += widths[col];
  return width;
}

// Height of each of the three header rows: every cell must fit its wrapped
// lines, and a cell merged over several rows can stretch them when needed.
function headerRowHeights(headerCells, widths, boldFont, headerSize = HEADER_SIZE, headerLineHeight = HEADER_LINE_HEIGHT) {
  const heights = [0, 0, 0];
  const needs = headerCells.map((item) => {
    const width = spanWidth(widths, item) - 2 * PAD_X;
    const lines = Math.max(1, wrapText(item.text, width, boldFont, headerSize).length);
    return lines * headerLineHeight + 2 * PAD_Y + 0.4;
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
  { onProgress = null, templateBytes = null } = {},
) {
  const useTemplate = !!templateBytes;
  const PAGE = useTemplate
    ? { width: 1008, height: 612 }
    : { width: 841.89, height: 595.28 };
  const MARGIN = { left: 14, right: 14, top: 14, bottom: 18 };
  const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

  const HEADER_SIZE = useTemplate ? 5 : 4;
  const DATA_SIZE = useTemplate ? 5 : 4;
  const HEADER_LINE_HEIGHT = useTemplate ? 5.8 : 4.8;
  const DATA_LINE_HEIGHT = useTemplate ? 5.8 : 4.8;

  const pdfDoc = useTemplate
    ? await PDFDocument.load(templateBytes)
    : await PDFDocument.create();
  pdfDoc.setTitle(TITLE);
  pdfDoc.setSubject(TITLE);

  const letterhead = useTemplate ? await PDFDocument.load(templateBytes) : null;

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const headerCells = headerLayout(new Date().getFullYear(), employees.length);
  const widths = computeWidths(headerCells, boldFont, CONTENT_WIDTH, HEADER_SIZE);
  const xs = [MARGIN.left];
  widths.forEach((width) => xs.push(xs[xs.length - 1] + width));
  const headerHeights = headerRowHeights(headerCells, widths, boldFont, HEADER_SIZE, HEADER_LINE_HEIGHT);

  const pages = [];
  let page = null;
  let y = 0;

  const bodyTop = useTemplate ? 510 : PAGE.height - MARGIN.top;
  const bodyBottom = useTemplate ? 40 : MARGIN.bottom + FOOTER_SPACE;

  const addPage = async () => {
    if (useTemplate) {
      const [copied] = await pdfDoc.copyPages(letterhead, [0]);
      pdfDoc.addPage(copied);
      pages.push(copied);
      page = copied;
    } else {
      page = pdfDoc.addPage([PAGE.width, PAGE.height]);
      pages.push(page);
    }
    y = bodyTop;
  };

  if (useTemplate) {
    page = pdfDoc.getPage(0);
    pages.push(page);
    y = bodyTop;
  } else {
    await addPage();
  }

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

      // All header cells use the lighter fill with black text.
      const headerFill = COLORS.headerLight;
      const headerText = COLORS.black;

      page.drawRectangle({
        x: left,
        y: cellBottom,
        width,
        height,
        color: headerFill,
        borderColor: COLORS.black,
        borderWidth: 0.5,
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
        headerText,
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

  const GROUP_TEXT_SIZE = GROUP_SIZE + 0.5;
  const GROUP_LINE_HEIGHT = GROUP_TEXT_SIZE + 1.4;

  // Fits a bold line inside one column, shrinking it only when it is wider
  // than the column.
  const drawFittedCentered = (text, col, size, height = GROUP_HEIGHT, color = COLORS.navy) => {
    if (!text) return;
    const left = xs[col];
    const width = widths[col];
    const maxWidth = width - 2 * PAD_X;
    const natural = boldFont.widthOfTextAtSize(text, size);
    const fitted = natural > maxWidth ? Math.max(3, (size * maxWidth) / natural) : size;
    const textWidth = boldFont.widthOfTextAtSize(text, fitted);
    page.drawText(text, {
      x: left + Math.max(0, (width - textWidth) / 2),
      y: y - height + height / 2 - fitted * 0.35,
      size: fitted,
      font: boldFont,
      color,
    });
  };

  // Draws wrapped bold lines centred in one column band, breaking long words
  // (break-word) so the text stays inside the cell.
  const drawGroupLines = (lines, col, size, lineHeight, height) => {
    if (!lines.length) return;
    const left = xs[col];
    const width = widths[col];
    const centerY = y - height / 2;
    lines.forEach((line, index) => {
      const lineCenter = centerY + ((lines.length - 1) / 2 - index) * lineHeight;
      const textWidth = boldFont.widthOfTextAtSize(line, size);
      page.drawText(line, {
        x: left + Math.max(0, (width - textWidth) / 2),
        y: lineCenter - size * 0.35,
        size,
        font: boldFont,
        color: COLORS.navy,
      });
    });
  };

  const drawGroupBand = (fill, height = GROUP_HEIGHT) => {
    page.drawRectangle({
      x: xs[0],
      y: y - height,
      width: xs[COLUMN_COUNT] - xs[0],
      height,
      color: fill,
      borderColor: COLORS.black,
      borderWidth: 0.5,
    });
  };

  // Unit-code row: the code sits in the OFFICE / DIVISION column, as on the
  // template's sample row (44 → 44.0000).
  const drawGroupCodeRow = (codeText) => {
    drawGroupBand(COLORS.white);
    const col = 2;
    const left = xs[col];
    const width = widths[col];
    const maxWidth = width - 2 * PAD_X;
    const natural = boldFont.widthOfTextAtSize(codeText, GROUP_TEXT_SIZE);
    const fitted = natural > maxWidth ? Math.max(3, (GROUP_TEXT_SIZE * maxWidth) / natural) : GROUP_TEXT_SIZE;
    page.drawText(codeText, {
      x: left + PAD_X,
      y: y - GROUP_HEIGHT + GROUP_HEIGHT / 2 - fitted * 0.35,
      size: fitted,
      font: boldFont,
      color: COLORS.navy,
    });
    y -= GROUP_HEIGHT;
  };

  // Draws wrapped bold lines centred across a span of columns (C..AN),
  // breaking long words (break-word) so the text stays inside the band.
  const drawGroupLinesSpan = (lines, startCol, endCol, size, lineHeight, height) => {
    if (!lines.length) return;
    const left = xs[startCol];
    const width = xs[endCol + 1] - xs[startCol];
    const centerY = y - height / 2;
    lines.forEach((line, index) => {
      const lineCenter = centerY + ((lines.length - 1) / 2 - index) * lineHeight;
      const textWidth = boldFont.widthOfTextAtSize(line, size);
      page.drawText(line, {
        x: left + PAD_X,
        y: lineCenter - size * 0.35,
        size,
        font: boldFont,
        color: COLORS.navy,
      });
    });
  };

  // Count + unit-name row: the count under TOTAL and the unit name spanning
  // columns C..AN on the template's tinted band, so a long unit name is not
  // limited to column C. The name wraps (break-word) and the band grows.
  const drawGroupNameRow = (count, nameLines, nameHeight) => {
    drawGroupBand(COLORS.groupFill, nameHeight);
    drawFittedCentered(String(count), 1, GROUP_TEXT_SIZE, nameHeight);
    drawGroupLinesSpan(nameLines, 2, COLUMN_COUNT - 1, GROUP_TEXT_SIZE, GROUP_LINE_HEIGHT, nameHeight);
    y -= nameHeight;
  };

  let employeeIndex = 0;
  const groups = fullPlantillaGroups(employees).map((group) => {
    let position = 0;
    const name = toWinAnsi(group.name || group.label);
    const nameSpanWidth = xs[COLUMN_COUNT] - xs[2];
    const nameLines = wrapText(
      name,
      nameSpanWidth - 2 * PAD_X,
      boldFont,
      GROUP_TEXT_SIZE,
    );
    const nameHeight = Math.max(
      GROUP_HEIGHT,
      Math.max(1, nameLines.length) * GROUP_LINE_HEIGHT + 2 * PAD_Y,
    );
    return {
      codeText: toWinAnsi(organizationalUnitCodeText(group.code)),
      name,
      nameLines,
      nameHeight,
      count: group.entries.length,
      rows: group.entries.map(({ employee }) => {
        const index = employeeIndex;
        employeeIndex += 1;
        const row = fullPlantillaRowValues(employee, position, related)
          .filter((_, col) => !CONTACT_COLUMNS.has(col))
          .map((value) => toWinAnsi(String(value ?? "")));
        position += 1;
        const wrapped = Array.from({ length: COLUMN_COUNT }, (_, col) =>
          wrapText(row[col] ?? "", widths[col] - 2 * PAD_X, font, DATA_SIZE),
        );
        const maxLines = Math.max(
          1,
          ...wrapped.map((lines) => Math.max(1, lines.length)),
        );
        return {
          row,
          wrapped,
          maxLines,
          rowHeight: maxLines * DATA_LINE_HEIGHT + 2 * PAD_Y,
          originalIndex: index,
        };
      }),
    };
  });

  if (!useTemplate) drawTitle();
  drawTableHead();

  let done = 0;
  for (const group of groups) {
    const firstHeight = group.rows[0]?.rowHeight ?? 0;
    if (
      y - GROUP_HEIGHT - group.nameHeight - firstHeight <
      bodyBottom
    ) {
      await addPage();
      drawTableHead();
    }

    drawGroupCodeRow(group.codeText);
    drawGroupNameRow(group.count, group.nameLines, group.nameHeight);

    for (const item of group.rows) {
      if (y - item.rowHeight < bodyBottom) {
        await addPage();
        drawTableHead();
        drawGroupCodeRow(group.codeText);
        drawGroupNameRow(group.count, group.nameLines, group.nameHeight);
      }

      const rowTop = y;
      const rowBottom = y - item.rowHeight;
      const fill = item.originalIndex % 2 === 1 ? COLORS.zebra : COLORS.white;

      for (let col = 0; col < COLUMN_COUNT; col += 1) {
        const left = xs[col];
        const width = widths[col];
        page.drawRectangle({
          x: left,
          y: rowBottom,
          width,
          height: item.rowHeight,
          color: fill,
          borderColor: COLORS.black,
          borderWidth: 0.5,
        });

        if (col === 0) {
          drawFittedCentered(item.row[0], 0, DATA_SIZE, item.rowHeight, COLORS.body);
        } else {
          const lines = item.wrapped[col];
          if (lines.length) {
            drawCenteredLines(
              page,
              lines,
              left,
              width,
              rowTop,
              item.rowHeight,
              font,
              DATA_SIZE,
              DATA_LINE_HEIGHT,
              COLORS.body,
            );
          }
        }
      }

      y = rowBottom;
      done += 1;
      onProgress?.(done, employees.length);
    }
  }

  const generated = `Generated ${formatDisplayDate(todayKey())}`;
  pages.forEach((current, index) => {
    current.drawText(generated, {
      x: MARGIN.left,
      y: 20,
      size: FOOTER_SIZE,
      font,
      color: COLORS.muted,
    });

    const label = `Page ${index + 1} of ${pages.length}`;
    const labelWidth = font.widthOfTextAtSize(label, FOOTER_SIZE);
    current.drawText(label, {
      x: PAGE.width - MARGIN.right - labelWidth,
      y: 20,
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
