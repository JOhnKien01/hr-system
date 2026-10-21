import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { templateUrl } from "./templateXLSX.js";
import { savePDFBlob } from "./exportFile.js";

// ─────────────────────────────────────────────────────────────
// PROFILE EXPORT PDF — drawn on the official DOTr letterhead
//
// public/templates/Export-template.pdf is the template: it carries the
// logos, the agency name and the footer. Every export page is a copy of
// that letterhead, and only the DATA is drawn on top of it — so the
// report needs no title block of its own.
//
// Block shapes match the ones drawReportPDF() takes:
//   { kind: "fields", title?, fields: [{ label, value }] }
//   { kind: "table",  title?, headers, colWeights, rows: [[value]] }
// ─────────────────────────────────────────────────────────────

const TEMPLATE_NAME = "Export-template.pdf";

// Letterhead geometry in points, read off the template: the body starts
// under the header block and stops above the footer.
const PAGE = { width: 595.32, height: 841.92 };
const MARGIN = { left: 72.024, right: 72.024, top: 672, bottom: 76 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

// Bottom-right corner of the letterhead's footer — free of its own text.
const PAGE_STAMP_Y = 29.16;

const COLORS = {
  sectionBg: rgb(26 / 255, 60 / 255, 110 / 255),
  sectionText: rgb(1, 1, 1),
  labelText: rgb(26 / 255, 60 / 255, 110 / 255),
  bodyText: rgb(20 / 255, 33 / 255, 56 / 255),
  zebra: rgb(244 / 255, 246 / 255, 250 / 255),
  grid: rgb(205 / 255, 212 / 255, 222 / 255),
  muted: rgb(110 / 255, 118 / 255, 130 / 255),
};

const SIZES = { section: 10, field: 9, cell: 7.5, stamp: 8 };
const LINE_HEIGHT = 10.5;
const CELL_LINE_HEIGHT = 9;

export async function fetchExportTemplateBytes() {
  const response = await fetch(templateUrl(TEMPLATE_NAME));

  if (!response.ok) {
    throw new Error(`Export template not found (HTTP ${response.status})`);
  }

  return response.arrayBuffer();
}

// Splits `text` into lines that fit `maxWidth`. A single word wider than
// the column is split character by character — a value is never dropped.
function wrapText(text, maxWidth, font, size) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);

  if (!words.length) return [""];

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

/**
 * Builds the export PDF on the letterhead and returns it as a Blob.
 *
 * `templateBytes` skips the download (the unit test passes the file
 * straight from disk) — everything else is drawn from the blocks.
 */
export async function buildExportPDF(
  blocks = [],
  { templateBytes = null, title = "", subject = "" } = {}
) {
  const bytes = templateBytes ?? (await fetchExportTemplateBytes());

  const pdfDoc = await PDFDocument.load(bytes);

  // A second load of the same file is the source for the extra pages —
  // every page gets the full letterhead, logos included.
  const letterhead = await PDFDocument.load(bytes);

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  if (title) pdfDoc.setTitle(title);
  if (subject) pdfDoc.setSubject(subject);

  const pages = [pdfDoc.getPage(0)];
  let page = pages[0];
  let y = MARGIN.top;

  const addPage = async () => {
    const [copied] = await pdfDoc.copyPages(letterhead, [0]);
    pdfDoc.addPage(copied);
    pages.push(copied);
    page = copied;
    y = MARGIN.top;
  };

  const drawSection = (text) => {
    if (y - 24 < MARGIN.bottom) return false;

    page.drawRectangle({
      x: MARGIN.left,
      y: y - 16,
      width: CONTENT_WIDTH,
      height: 16,
      color: COLORS.sectionBg,
    });

    page.drawText(String(text).toUpperCase(), {
      x: MARGIN.left + 5,
      y: y - 11.5,
      size: SIZES.section,
      font: boldFont,
      color: COLORS.sectionText,
    });

    y -= 24;
    return true;
  };

  const drawFields = async (fields = []) => {
    const labelWidth = Math.min(150, CONTENT_WIDTH * 0.33);
    const valueWidth = CONTENT_WIDTH - labelWidth - 8;

    for (const { label, value } of fields) {
      const lines = wrapText(value || "—", valueWidth, font, SIZES.field);
      const height = Math.max(12, lines.length * LINE_HEIGHT) + 4;

      if (y - height < MARGIN.bottom) {
        await addPage();
      }

      page.drawText(String(label), {
        x: MARGIN.left,
        y: y - 9,
        size: SIZES.field,
        font: boldFont,
        color: COLORS.labelText,
      });

      lines.forEach((line, index) => {
        page.drawText(line, {
          x: MARGIN.left + labelWidth + 8,
          y: y - 9 - index * LINE_HEIGHT,
          size: SIZES.field,
          font,
          color: COLORS.bodyText,
        });
      });

      page.drawLine({
        start: { x: MARGIN.left, y: y - height + 2 },
        end: { x: MARGIN.left + CONTENT_WIDTH, y: y - height + 2 },
        thickness: 0.5,
        color: COLORS.grid,
      });

      y -= height;
    }

    y -= 6;
  };

  const drawTable = async (block) => {
    const { headers = [], colWeights = [], rows = [] } = block;
    const weights = headers.map((_, index) =>
      colWeights?.[index] > 0 ? colWeights[index] : 1
    );
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const widths = weights.map((weight) => (weight / weightTotal) * CONTENT_WIDTH);

    const xs = [];
    let cursor = MARGIN.left;
    widths.forEach((width) => {
      xs.push(cursor);
      cursor += width;
    });

    const padX = 3;
    const headerLines = headers.map((header, index) =>
      wrapText(String(header), widths[index] - padX * 2, boldFont, SIZES.cell)
    );
    const headerHeight =
      Math.max(...headerLines.map((lines) => lines.length)) * CELL_LINE_HEIGHT + 6;

    const drawHeader = () => {
      page.drawRectangle({
        x: MARGIN.left,
        y: y - headerHeight,
        width: CONTENT_WIDTH,
        height: headerHeight,
        color: COLORS.sectionBg,
      });

      headers.forEach((header, index) => {
        headerLines[index].forEach((line, lineIndex) => {
          page.drawText(line, {
            x: xs[index] + padX,
            y:
              y -
              headerHeight +
              4 +
              (headerLines[index].length - 1 - lineIndex) * CELL_LINE_HEIGHT,
            size: SIZES.cell,
            font: boldFont,
            color: COLORS.sectionText,
          });
        });
      });

      y -= headerHeight;
    };

    if (y - headerHeight < MARGIN.bottom) {
      await addPage();
    }

    drawHeader();

    for (const [rowIndex, values] of rows.entries()) {
      const cellLines = values.map((value, index) =>
        wrapText(String(value ?? ""), widths[index] - padX * 2, font, SIZES.cell)
      );
      const rowHeight =
        Math.max(...cellLines.map((lines) => lines.length)) * CELL_LINE_HEIGHT + 5;

      if (y - rowHeight < MARGIN.bottom) {
        await addPage();
        drawHeader();
      }

      if (rowIndex % 2 === 0) {
        page.drawRectangle({
          x: MARGIN.left,
          y: y - rowHeight,
          width: CONTENT_WIDTH,
          height: rowHeight,
          color: COLORS.zebra,
        });
      }

      values.forEach((value, index) => {
        cellLines[index].forEach((line, lineIndex) => {
          page.drawText(line, {
            x: xs[index] + padX,
            y:
              y -
              rowHeight +
              3 +
              (cellLines[index].length - 1 - lineIndex) * CELL_LINE_HEIGHT,
            size: SIZES.cell,
            font,
            color: COLORS.bodyText,
          });
        });

        if (index > 0) {
          page.drawLine({
            start: { x: xs[index], y: y - rowHeight },
            end: { x: xs[index], y },
            thickness: 0.5,
            color: COLORS.grid,
          });
        }
      });

      page.drawLine({
        start: { x: MARGIN.left, y: y - rowHeight },
        end: { x: MARGIN.left + CONTENT_WIDTH, y: y - rowHeight },
        thickness: 0.5,
        color: COLORS.grid,
      });

      y -= rowHeight;
    }

    y -= 8;
  };

  for (const block of blocks) {
    if (block.title) {
      const drawn = drawSection(block.title);

      if (!drawn) {
        await addPage();
        drawSection(block.title);
      }
    }

    if (block.kind === "fields") {
      await drawFields(block.fields);
    } else if (block.kind === "table") {
      await drawTable(block);
    }
  }

  // Page stamp, bottom right — the letterhead's own footer stays intact.
  pages.forEach((current, index) => {
    const stamp = `Page ${index + 1} of ${pages.length}`;

    current.drawText(stamp, {
      x: PAGE.width - MARGIN.right - font.widthOfTextAtSize(stamp, SIZES.stamp),
      y: PAGE_STAMP_Y,
      size: SIZES.stamp,
      font,
      color: COLORS.muted,
    });
  });

  const pdfBytes = await pdfDoc.save();

  return new Blob([pdfBytes], { type: "application/pdf" });
}

/**
 * Exports a report on the letterhead.
 *
 * `save: false` returns the Blob without writing the file — that Blob is
 * what the export preview shows. `templateBytes` skips the template
 * download (used by the tests).
 */
export async function exportTemplatePDF({
  blocks = [],
  fileName = "export.pdf",
  title = "",
  subject = "",
  save = true,
  templateBytes = null,
}) {
  const bytes = templateBytes ?? (await fetchExportTemplateBytes());
  const blob = await buildExportPDF(blocks, { templateBytes: bytes, title, subject });

  if (save) {
    await savePDFBlob(blob, fileName);
  }

  return blob;
}
