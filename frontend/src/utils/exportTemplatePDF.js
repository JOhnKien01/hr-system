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
//
// The header's lowest ink is the e-mail line at y≈735 (its rule at 733);
// the body starts at 710, so the content sits just under the letterhead
// instead of leaving a blank band above it.
const PAGE = { width: 595.32, height: 841.92 };
const MARGIN = { left: 72.024, right: 72.024, top: 710, bottom: 76 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

// Bottom-right corner of the letterhead's footer — free of its own text.
const PAGE_STAMP_Y = 29.16;

const COLORS = {
  // Navy: the section bars and the field labels.
  sectionBg: rgb(30 / 255, 58 / 255, 109 / 255),
  sectionText: rgb(1, 1, 1),
  labelText: rgb(30 / 255, 58 / 255, 109 / 255),
  // Dark charcoal for the values.
  bodyText: rgb(51 / 255, 51 / 255, 51 / 255),
  zebra: rgb(244 / 255, 246 / 255, 250 / 255),
  // A light blue-gray rule between rows — a guide, not a table border.
  grid: rgb(216 / 255, 224 / 255, 235 / 255),
  muted: rgb(110 / 255, 118 / 255, 130 / 255),
};

// Type density. "normal" is the report setting (9 pt values, 9 pt bold
// labels, 10 pt section bars); "compact" is the tight setting a wide table
// needs (the Employee Data Only roster keeps all eight columns on one page).
const DENSITY = {
  normal: {
    section: 10,
    field: 9,
    cell: 7.5,
    stamp: 8,
    lineHeight: 10.5,
    cellLineHeight: 9,
    rowPad: 6,
    minRow: 13,
    sectionBand: 16,
    sectionGap: 8,
    fieldsGap: 6,
    titleGap: 11,
  },
  compact: {
    section: 7.5,
    field: 7,
    cell: 6,
    stamp: 6.5,
    lineHeight: 8.4,
    cellLineHeight: 6.8,
    rowPad: 1,
    minRow: 8,
    sectionBand: 10,
    sectionGap: 3,
    fieldsGap: 3,
    titleGap: 8,
  },
};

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
  { templateBytes = null, title = "", subject = "", compact = false, topMargin = null } = {}
) {
  const bytes = templateBytes ?? (await fetchExportTemplateBytes());
  const density = compact ? DENSITY.compact : DENSITY.normal;
  const topY = topMargin ?? MARGIN.top;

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
  let y = topY;

  const addPage = async () => {
    const [copied] = await pdfDoc.copyPages(letterhead, [0]);
    pdfDoc.addPage(copied);
    pages.push(copied);
    page = copied;
    y = topY;
  };

  // A section band: the dark bar with the section's name. `uppercase` is
  // on for section titles and off for a record's own name.
  const drawSection = (text, { uppercase = true } = {}) => {
    const band = density.sectionBand;
    const gap = density.sectionGap;
    if (y - (band + gap) < MARGIN.bottom) return false;

    page.drawRectangle({
      x: MARGIN.left,
      y: y - band,
      width: CONTENT_WIDTH,
      height: band,
      color: COLORS.sectionBg,
    });

    page.drawText(uppercase ? String(text).toUpperCase() : String(text), {
      x: MARGIN.left + 5,
      y: y - band + (band - density.section) / 2 + 1,
      size: density.section,
      font: boldFont,
      color: COLORS.sectionText,
    });

    y -= band + gap;
    return true;
  };

  // A title — plain bold text, a little larger than the field labels. The
  // navy band belongs to the section headers (the field groups); a table's
  // name and an employee's name only need to stand out.
  const drawTitle = (text, { uppercase = true } = {}) => {
    const size = density.field + 1;

    page.drawText(uppercase ? String(text).toUpperCase() : String(text), {
      x: MARGIN.left,
      y: y - size,
      size,
      font: boldFont,
      color: COLORS.labelText,
    });

    // A blank line's worth of space under the title before the content.
    y -= size + density.titleGap;
  };

  // The two-column geometry: the label takes about 35% of the width, the
  // value the rest. A long label may not push the value column too far.
  const LABEL_WIDTH = Math.min(170, CONTENT_WIDTH * 0.35);
  const VALUE_WIDTH = CONTENT_WIDTH - LABEL_WIDTH - 8;

  // The height of one label/value row.
  const fieldHeight = (value) => {
    const lines = wrapText(value || "—", VALUE_WIDTH, font, density.field);
    return Math.max(density.minRow, lines.length * density.lineHeight) + density.rowPad;
  };

  const drawFields = async (fields = []) => {
    for (const { label, value } of fields) {
      const lines = wrapText(value || "—", VALUE_WIDTH, font, density.field);
      const height = Math.max(density.minRow, lines.length * density.lineHeight) + density.rowPad;

      if (y - height < MARGIN.bottom) {
        await addPage();
      }

      page.drawText(String(label), {
        x: MARGIN.left,
        y: y - density.field,
        size: density.field,
        font: boldFont,
        color: COLORS.labelText,
      });

      lines.forEach((line, index) => {
        page.drawText(line, {
          x: MARGIN.left + LABEL_WIDTH + 8,
          y: y - density.field - index * density.lineHeight,
          size: density.field,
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

    y -= density.fieldsGap;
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
      wrapText(String(header), widths[index] - padX * 2, boldFont, density.cell)
    );
    const headerHeight =
      Math.max(...headerLines.map((lines) => lines.length)) * density.cellLineHeight + 6;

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
              (headerLines[index].length - 1 - lineIndex) * density.cellLineHeight,
            size: density.cell,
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
        wrapText(String(value ?? ""), widths[index] - padX * 2, font, density.cell)
      );
      const rowHeight =
        Math.max(...cellLines.map((lines) => lines.length)) * density.cellLineHeight + 5;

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
              (cellLines[index].length - 1 - lineIndex) * density.cellLineHeight,
            size: density.cell,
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
    // A record heading — the employee's own name, plain bold text, starting
    // a fresh page so records never run into each other.
    if (block.kind === "heading") {
      if (block.pageBreakBefore) {
        await addPage();
      }
      drawTitle(block.text, { uppercase: false });
      continue;
    }

    // A table carries its name as plain bold text, not a band.
    if (block.kind === "table") {
      if (block.title) drawTitle(block.title);
      await drawTable(block);
      continue;
    }

    if (block.kind === "fields") {
      // A section header is never left stranded at the foot of a page: the
      // band and its first row are kept together.
      if (block.title) {
        const first = (block.fields || [])[0];
        const reserve = density.sectionBand + density.sectionGap + fieldHeight(first?.value);

        if (y - reserve < MARGIN.bottom) {
          await addPage();
        }

        drawSection(block.title);
      }

      await drawFields(block.fields);
    }
  }

  // Page stamp, bottom right — the letterhead's own footer stays intact.
  pages.forEach((current, index) => {
    const stamp = `Page ${index + 1} of ${pages.length}`;

    current.drawText(stamp, {
      x: PAGE.width - MARGIN.right - font.widthOfTextAtSize(stamp, density.stamp),
      y: PAGE_STAMP_Y,
      size: density.stamp,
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
  compact = false,
  topMargin = null,
}) {
  const bytes = templateBytes ?? (await fetchExportTemplateBytes());
  const blob = await buildExportPDF(blocks, {
    templateBytes: bytes,
    title,
    subject,
    compact,
    topMargin,
  });

  if (save) {
    await savePDFBlob(blob, fileName);
  }

  return blob;
}
