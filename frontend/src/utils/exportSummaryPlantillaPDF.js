import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import {
  fullPlantillaGroups,
  organizationalUnitCodeText,
} from "./exportFullPlantillaXLSX.js";
import { toWinAnsi } from "./exportTemplatePDF.js";
import { formatDisplayDate } from "./date.js";

const DOC_TITLE = "Plantilla Employee Data";
const TITLE = "PLANTILLA EMPLOYEE DATA";

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { left: 14, right: 14, top: 14, bottom: 18 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

const HEADER_SIZE = 7;
const HEADER_LINE_HEIGHT = 8.4;
const GROUP_SIZE = 7;
const GROUP_HEIGHT = 12;
const DATA_SIZE = 7;
const DATA_LINE_HEIGHT = 8.4;
const PAD_X = 1.2;
const PAD_Y = 1.4;
const TITLE_SIZE = 11;
const TITLE_GAP = 5;
const SUBTITLE_SIZE = 7;
const FOOTER_SIZE = 6;
const FOOTER_SPACE = 12;

const COLORS = {
  navy: rgb(30 / 255, 58 / 255, 109 / 255),
  white: rgb(1, 1, 1),
  body: rgb(51 / 255, 51 / 255, 51 / 255),
  zebra: rgb(246 / 255, 248 / 255, 251 / 255),
  grid: rgb(216 / 255, 224 / 255, 235 / 255),
  sectionBg: rgb(30 / 255, 58 / 255, 109 / 255),
  muted: rgb(110 / 255, 118 / 255, 130 / 255),
  groupFill: rgb(217 / 255, 226 / 255, 243 / 255),
  headerLight: rgb(224 / 255, 232 / 255, 245 / 255),
  black: rgb(0, 0, 0),
};

// 8 core columns weights.
const COLUMN_WEIGHTS = [8, 24, 26, 30, 26, 27, 12, 17];
const COLUMN_COUNT = COLUMN_WEIGHTS.length;
const HEADERS = [
  "No.",
  "EMPLOYEE NAME",
  "PLANTILLA ITEM NUMBER",
  "POSITION TITLE",
  "OPERATING UNIT",
  "PLACE OF ASSIGNMENT",
  "SEX",
  "STATUS",
];

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
};

function wrapText(text, maxWidth, font, size) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      line = word;
      continue;
    }
    let chunk = "";
    for (const char of word) {
      if (chunk && font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildSummaryPlantillaPDF(
  employees = [],
  { onProgress = null, templateBytes = null } = {},
) {
  const useTemplate = !!templateBytes;
  const pdfDoc = useTemplate
    ? await PDFDocument.load(templateBytes)
    : await PDFDocument.create();
  pdfDoc.setTitle(DOC_TITLE);
  pdfDoc.setSubject(DOC_TITLE);

  const letterhead = useTemplate ? await PDFDocument.load(templateBytes) : null;

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const PAGE = useTemplate
    ? { width: 595.28, height: 841.89 }
    : { width: 595.28, height: 841.89 };
  const MARGIN = { left: 14, right: 14, top: 14, bottom: 18 };
  const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

  const contentWidth = CONTENT_WIDTH;
  const minTotal = COLUMN_WEIGHTS.reduce((s, w) => s + w, 0);
  const widths = COLUMN_WEIGHTS.map((w) => (w / minTotal) * contentWidth);
  const xs = [MARGIN.left];
  widths.forEach((w) => xs.push(xs[xs.length - 1] + w));

  const pages = [];
  let page = null;
  let y = 0;

  const bodyTop = useTemplate ? 710 : PAGE.height - MARGIN.top;
  const bodyBottom = useTemplate ? 76 : MARGIN.bottom + FOOTER_SPACE;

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

  const drawCenteredLines = (lines, left, width, top, height, textFont, size, lineHeight, color) => {
    const centerY = top - height / 2;
    lines.forEach((line, index) => {
      const lineCenter = centerY + ((lines.length - 1) / 2 - index) * lineHeight;
      const baseline = lineCenter - size * 0.35;
      const textWidth = textFont.widthOfTextAtSize(line, size);
      page.drawText(line, {
        x: left + Math.max(0, (width - textWidth) / 2),
        y: baseline,
        size,
        font: textFont,
        color,
      });
    });
  };

  const drawTableHead = () => {
    const wrappedHeaders = HEADERS.map((h, col) =>
      wrapText(h, widths[col] - 2 * PAD_X, boldFont, HEADER_SIZE),
    );
    const maxLines = Math.max(
      1,
      ...wrappedHeaders.map((lines) => Math.max(1, lines.length)),
    );
    const height = maxLines * HEADER_LINE_HEIGHT + 2 * PAD_Y;
    for (let col = 0; col < COLUMN_COUNT; col++) {
      const left = xs[col];
      const width = widths[col];
      page.drawRectangle({
        x: left,
        y: y - height,
        width,
        height,
        color: COLORS.sectionBg,
        borderColor: COLORS.grid,
        borderWidth: 0.5,
      });
      drawCenteredLines(
        wrappedHeaders[col],
        left,
        width,
        y,
        height,
        boldFont,
        HEADER_SIZE,
        HEADER_LINE_HEIGHT,
        COLORS.white,
      );
    }
    y -= height;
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
    const subtitle = `${employees.length} ${employees.length === 1 ? "employee" : "employees"} · Generated ${formatDisplayDate(todayKey())}`;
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

  const drawFittedCentered = (text, col, size, height, color = COLORS.navy) => {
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

  const drawGroupBand = (fill, height) => {
    page.drawRectangle({
      x: xs[0],
      y: y - height,
      width: xs[COLUMN_COUNT] - xs[0],
      height,
      color: fill,
      borderColor: COLORS.grid,
      borderWidth: 0.5,
    });
  };

  const drawGroupCodeRow = (codeText) => {
    drawGroupBand(COLORS.white, GROUP_HEIGHT);
    // span all columns
    const width = xs[COLUMN_COUNT] - xs[0];
    page.drawText(codeText, {
      x: xs[1] + PAD_X,
      y: y - GROUP_HEIGHT + GROUP_HEIGHT / 2 - GROUP_SIZE * 0.35,
      size: GROUP_SIZE,
      font: boldFont,
      color: COLORS.navy,
    });
    y -= GROUP_HEIGHT;
  };

  const drawGroupNameRow = (count, nameLines, nameHeight) => {
    drawGroupBand(COLORS.groupFill, nameHeight);
    drawFittedCentered(String(count), 0, GROUP_SIZE, nameHeight, COLORS.navy);
    // name spanning cols 1..end
    const left = xs[1];
    const width = xs[COLUMN_COUNT] - xs[1];
    const centerY = y - nameHeight / 2;
    nameLines.forEach((line, index) => {
      const lineCenter = centerY + ((nameLines.length - 1) / 2 - index) * (GROUP_SIZE + 1.4);
      page.drawText(line, {
        x: left + PAD_X,
        y: lineCenter - GROUP_SIZE * 0.35,
        size: GROUP_SIZE,
        font: boldFont,
        color: COLORS.navy,
      });
    });
    y -= nameHeight;
  };

  const groups = fullPlantillaGroups(employees).map((group) => {
    const name = toWinAnsi(group.name || group.label);
    const nameWidth = xs[COLUMN_COUNT] - xs[1];
    const nameLines = wrapText(name, nameWidth - 2 * PAD_X, boldFont, GROUP_SIZE);
    const nameHeight = Math.max(GROUP_HEIGHT, Math.max(1, nameLines.length) * (GROUP_SIZE + 1.4) + 2 * PAD_Y);
    let position = 0;
    const rows = group.entries.map(({ employee }) => {
      const idx = position;
      position += 1;
      const values = [
        String(idx + 1),
        toWinAnsi(String((employee.full_name || [employee.first_name, employee.middle_name, employee.last_name].filter(Boolean).join(" ")) || "")),
        toWinAnsi(String(employee.plantilla_item_no ?? "")),
        toWinAnsi(String(employee.position_title ?? "")),
        toWinAnsi(String(employee.operating_unit_name ?? "").toUpperCase()),
        toWinAnsi(String(employee.place_name ?? "")),
        toWinAnsi(String(employee.sex ?? "").toUpperCase()),
        toWinAnsi(String(employee.employment_status_name ?? "").toUpperCase()),
      ];
      const wrapped = values.map((v, col) => wrapText(v, widths[col] - 2 * PAD_X, font, DATA_SIZE));
      const maxLines = Math.max(1, ...wrapped.map((l) => Math.max(1, l.length)));
      return { values, wrapped, maxLines, rowHeight: maxLines * DATA_LINE_HEIGHT + 2 * PAD_Y };
    });
    return {
      codeText: toWinAnsi(organizationalUnitCodeText(group.code)),
      nameLines,
      nameHeight,
      count: group.entries.length,
      rows,
    };
  });

  drawTitle();
  drawTableHead();

  let dataRowIndex = 0;
  for (const group of groups) {
    const firstHeight = group.rows[0]?.rowHeight ?? 0;
    if (y - GROUP_HEIGHT - group.nameHeight - firstHeight < bodyBottom) {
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
      // zebra by index within group? use running count
      const fill = COLORS.white;
      for (let col = 0; col < COLUMN_COUNT; col++) {
        const left = xs[col];
        const width = widths[col];
        page.drawRectangle({
          x: left,
          y: rowBottom,
          width,
          height: item.rowHeight,
          color: dataRowIndex % 2 === 0 ? COLORS.zebra : COLORS.white,
          borderColor: COLORS.grid,
          borderWidth: 0.5,
        });
        if (col === 0) {
          drawFittedCentered(item.values[0], 0, DATA_SIZE, item.rowHeight, COLORS.body);
        } else {
          const lines = item.wrapped[col];
          lines.forEach((line, index) => {
            const textWidth = font.widthOfTextAtSize(line, DATA_SIZE);
            page.drawText(line, {
              x: left + Math.max(PAD_X, (width - textWidth) / 2),
              y: rowTop - DATA_SIZE - index * DATA_LINE_HEIGHT,
              size: DATA_SIZE,
              font,
              color: COLORS.body,
            });
          });
        }
      }
      y = rowBottom;
      dataRowIndex += 1;
      onProgress?.(1, employees.length);
    }
  }

  // Grand total row at the end.
  const totalHeight = GROUP_HEIGHT;
  if (y - totalHeight < bodyBottom) {
    await addPage();
    drawTableHead();
  }
  drawGroupBand(COLORS.groupFill, totalHeight);
  page.drawText(String(employees.length), {
    x: xs[0] + PAD_X,
    y: y - totalHeight + totalHeight / 2 - DATA_SIZE * 0.35,
    size: DATA_SIZE,
    font: boldFont,
    color: COLORS.navy,
  });
  page.drawText("TOTAL EMPLOYEES", {
    x: xs[1] + PAD_X,
    y: y - totalHeight + totalHeight / 2 - DATA_SIZE * 0.35,
    size: DATA_SIZE,
    font: boldFont,
    color: COLORS.navy,
  });
  y -= totalHeight;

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

export async function summaryPlantillaPDFBlob(employees = [], options = {}) {
  const bytes = await buildSummaryPlantillaPDF(employees, options);
  return new Blob([bytes], { type: "application/pdf" });
}