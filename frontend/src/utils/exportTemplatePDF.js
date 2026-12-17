import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { templateUrl } from "./templateXLSX.js";
import { savePDFBlob } from "./exportFile.js";
import { formatPercent } from "./organizationalUnits.js";

// ─────────────────────────────────────────────────────────────
// PROFILE EXPORT PDF — drawn on the official DOTr letterhead
//
// public/templates/Export-template.pdf is the template: it carries the
// logos, the agency name and the footer. Every export page is a copy of
// that letterhead, and only the DATA is drawn on top of it — so the
// report needs no title block of its own.
//
// Block shapes (the same shapes the other report documents are built from):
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
// Exact A4 portrait dimensions; the template's own box is a fraction larger.
const A4 = { width: 595.28, height: 841.89 };
const PAGE = { width: A4.width, height: A4.height };
const MARGIN = { left: 72.024, right: 72.024, top: 710, bottom: 76 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;

// The letterhead already carries this agency contact block, but its three
// parts are not aligned to the report's table edges. Cover that strip and
// redraw the same text on the same boundaries the Leave Record PDF uses.
const AGENCY_FOOTER = {
  size: 8.04,
  firstY: 47.4,
  secondY: 38.28,
  left: "A7 Swamp, 3K Building",
  center: "Regional Director",
  right: "(074) 661 1481",
  second: "Betag, La Trinidad, Benguet",
};

function drawAgencyFooter(page, font) {
  page.drawRectangle({
    x: 0,
    y: 33,
    width: PAGE.width,
    height: 27,
    color: rgb(1, 1, 1),
  });

  const left = MARGIN.left;
  const right = PAGE.width - MARGIN.right;
  const place = (text, align, y) => {
    const width = font.widthOfTextAtSize(text, AGENCY_FOOTER.size);
    const maxX = right - width;
    const x = Math.min(
      maxX,
      Math.max(
        left,
        align === "center"
          ? (left + right - width) / 2
          : align === "right"
            ? maxX
            : left
      )
    );
    page.drawText(text, {
      x,
      y,
      size: AGENCY_FOOTER.size,
      font,
      color: rgb(0, 0, 0),
    });
  };

  place(AGENCY_FOOTER.left, "left", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.center, "center", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.right, "right", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.second, "left", AGENCY_FOOTER.secondY);
}

// A #rrggbb colour as a pdf-lib colour; anything else falls back to gray.
function hexColor(hex, fallback = [107, 114, 128]) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!match) return rgb(fallback[0] / 255, fallback[1] / 255, fallback[2] / 255);
  const value = parseInt(match[1], 16);
  return rgb(
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
  );
}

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
  // The grid style's cell rule: solid black, so consecutive records are
  // unmistakably separate rows.
  rule: rgb(0, 0, 0),
};

// Cell-rule thickness for the grid style (0.5–0.75 pt).
const RULE_WIDTH = 0.6;

// Type density. "normal" is the report setting (9 pt values, 9 pt bold
// labels, 10 pt section bars); "compact" is the tight setting a wide table
// needs (the Employee Data Only roster keeps all eight columns on one page).
const DENSITY = {
  normal: {
    section: 10,
    field: 9,
    cell: 7.5,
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

// Splits `text` into lines that fit `maxWidth`. Words stay whole; a word that
// cannot fit alone is first split at its own punctuation (hyphen, slash,
// underscore) — e.g. a plantilla code breaks at its item separators, never
// letter by letter. The character fallback is a last resort for a single
// unbreakable token wider than any column.
// Typographic characters that WinAnsi does not carry but whose meaning is
// obvious in a report; anything else outside Latin-1 becomes "?".
const WIN_ANSI_REPLACEMENTS = {
  "\u2192": "->",
  "\u2190": "<-",
  "\u2194": "<->",
  "\u21D2": "=>",
  "\u2018": "'",
  "\u2019": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2026": "...",
  "\u2022": "-",
  "\u00A0": " ",
  "\u2265": ">=",
  "\u2264": "<=",
};

// Latin-1 plus the WinAnsi printable range is safe; everything else is mapped
// or replaced. Iterating code points (not a regex) keeps control characters
// out of the source and the conversion itself simple.
export const toWinAnsi = (text) =>
  Array.from(String(text ?? ""))
    .map((char) =>
      char.charCodeAt(0) <= 0xff ? char : WIN_ANSI_REPLACEMENTS[char] ?? "?",
    )
    .join("");

// Walks a block list (labels, headers, rows, notes, values — arrays and plain
// objects included) and converts every string in it.
function sanitizeForWinAnsi(value) {
  if (typeof value === "string") return toWinAnsi(value);
  if (Array.isArray(value)) return value.map(sanitizeForWinAnsi);
  if (value && typeof value === "object") {
    const next = {};
    for (const [key, entry] of Object.entries(value)) {
      next[key] = sanitizeForWinAnsi(entry);
    }
    return next;
  }
  return value;
}

function wrapText(text, maxWidth, font, size) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);

  if (!words.length) return [""];

  const lines = [];
  let line = "";

  for (const word of words) {
    const atoms = word.match(/[^/_-]+[-_/]?/g) || [word];

    for (const [index, atom] of atoms.entries()) {
      // Only the first atom of a word needs the inter-word space.
      const joiner = index === 0 && line ? " " : "";
      const candidate = line + joiner + atom;

      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }

      if (line) lines.push(line);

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

/**
 * Builds the export PDF on the letterhead and returns it as a Blob.
 *
 * `templateBytes` skips the download (the unit test passes the file
 * straight from disk) — everything else is drawn from the blocks.
 */
export async function buildExportPDF(
  content = [],
  { templateBytes = null, title = "", subject = "", compact = false, topMargin = null } = {}
) {
  // Base-14 fonts are limited to WinAnsi, and stored text is not: a promotion's
  // "Step 1 → Step 2" in the History log is enough to make pdf-lib throw
  // `WinAnsi cannot encode "→"`, which surfaced as a blank export preview.
  // Every block's text is converted once here, before anything is measured or
  // drawn, so no table cell or field can carry an unencodable character.
  const blocks = sanitizeForWinAnsi(content);
  const bytes = templateBytes ?? (await fetchExportTemplateBytes());
  const density = compact ? DENSITY.compact : DENSITY.normal;
  const topY = topMargin ?? MARGIN.top;

  const pdfDoc = await PDFDocument.load(bytes);

  // A second load of the same file is the source for the extra pages —
  // every page gets the full letterhead, logos included.
  const letterhead = await PDFDocument.load(bytes);

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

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

  // A small line under a section bar: a block's note (the month shown, the
  // active filter, ...).
  const drawNote = (text) => {
    page.drawText(String(text), {
      x: MARGIN.left + 1,
      y: y - 8,
      size: 8,
      font: italicFont,
      color: COLORS.muted,
    });
    y -= 13;
  };

  // The report's own headline, centred under the letterhead, with the
  // generation line beneath it.
  const drawReportTitle = (block) => {
    const size = 15;
    const text = String(block.text || "").toUpperCase();
    const width = boldFont.widthOfTextAtSize(text, size);

    page.drawText(text, {
      x: MARGIN.left + (CONTENT_WIDTH - width) / 2,
      y: y - size,
      size,
      font: boldFont,
      color: COLORS.labelText,
    });
    y -= size + 7;

    if (block.note) {
      const note = String(block.note);
      const noteWidth = font.widthOfTextAtSize(note, 8.5);
      page.drawText(note, {
        x: MARGIN.left + (CONTENT_WIDTH - noteWidth) / 2,
        y: y - 8.5,
        size: 8.5,
        font,
        color: COLORS.muted,
      });
      y -= 16;
    }
  };

  // Summary cards — a row of three on the portrait page, each with the
  // dashboard's accent colour along its edge.
  const drawStats = async (block) => {
    const items = block.items || [];
    if (!items.length) return;

    const gap = 8;
    const perRow = Math.min(items.length, 3);
    const cardWidth = (CONTENT_WIDTH - gap * (perRow - 1)) / perRow;
    const cardHeight = 44;

    for (let index = 0; index < items.length; index += perRow) {
      const row = items.slice(index, index + perRow);

      if (y - cardHeight < MARGIN.bottom) {
        await addPage();
      }

      row.forEach((item, column) => {
        const x = MARGIN.left + column * (cardWidth + gap);

        page.drawRectangle({
          x,
          y: y - cardHeight,
          width: cardWidth,
          height: cardHeight,
          color: rgb(1, 1, 1),
          borderColor: COLORS.grid,
          borderWidth: 0.8,
        });
        page.drawRectangle({
          x,
          y: y - cardHeight,
          width: 3,
          height: cardHeight,
          color: hexColor(item.color, [30, 58, 109]),
        });

        wrapText(String(item.label ?? ""), cardWidth - 14, font, 6.8)
          .slice(0, 3)
          .forEach((line, lineIndex) => {
            page.drawText(line, {
              x: x + 9,
              y: y - 11 - lineIndex * 8,
              size: 6.8,
              font,
              color: COLORS.muted,
            });
          });

        page.drawText(String(item.value ?? "0"), {
          x: x + 9,
          y: y - cardHeight + 11,
          size: 16,
          font: boldFont,
          color: COLORS.bodyText,
        });
      });

      y -= cardHeight + gap;
    }
  };

  // One ring slice as an SVG path — an arc strip between the outer and the
  // inner radius, filled with the slice's colour. The path's Y axis runs
  // downwards from the ring's centre, as drawSvgPath expects.
  const ringSlicePath = (from, to, radius, thickness) => {
    const sweep = to - from;
    const steps = Math.max(2, Math.ceil((sweep / (Math.PI * 2)) * 180));
    const outer = [];
    const inner = [];

    for (let step = 0; step <= steps; step += 1) {
      const angle = from + (sweep * step) / steps;
      outer.push([Math.cos(angle) * radius, -Math.sin(angle) * radius]);
      inner.push([
        Math.cos(angle) * (radius - thickness),
        -Math.sin(angle) * (radius - thickness),
      ]);
    }

    const points = [...outer, ...inner.reverse()];
    const [first, ...rest] = points;
    return `M ${first[0]} ${first[1]} ${rest
      .map(([x, y]) => `L ${x} ${y}`)
      .join(" ")} Z`;
  };

  // A doughnut with its legend: each category's share printed beside its
  // count, and the total (or the empty-state line) in the middle.
  const drawDoughnut = async (block) => {
    const slices = (block.slices || []).filter((slice) => slice && slice.label);
    // Extra legend rows (e.g. a separate Vacant total) print beside the ring
    // without becoming slices — the chart itself keeps its own distribution.
    const extras = (block.legendExtra || []).filter((slice) => slice && slice.label);
    const legendItems = [...slices, ...extras];
    const radius = 52;
    const thickness = 24;
    const height = Math.max(radius * 2 + 8, legendItems.length * 12 + 10);

    if (y - height < MARGIN.bottom) {
      await addPage();
    }

    const cx = MARGIN.left + radius + 2;
    const cy = y - height / 2;
    const total = slices.reduce((sum, slice) => sum + Number(slice.value || 0), 0);

    if (total > 0) {
      let angle = -Math.PI / 2;

      slices.forEach((slice) => {
        const value = Number(slice.value || 0);
        if (value <= 0) return;

        const sweep = (value / total) * Math.PI * 2;
        page.drawSvgPath(ringSlicePath(angle, angle + sweep, radius, thickness), {
          x: cx,
          y: cy,
          color: hexColor(slice.color),
        });
        angle += sweep;
      });

      const totalText = String(block.totalValue ?? total);
      const totalWidth = boldFont.widthOfTextAtSize(totalText, 14);
      page.drawText(totalText, {
        x: cx - totalWidth / 2,
        y: cy + 1,
        size: 14,
        font: boldFont,
        color: COLORS.bodyText,
      });

      const label = String(block.totalLabel || "Total");
      const labelWidth = font.widthOfTextAtSize(label, 6.5);
      page.drawText(label, {
        x: cx - labelWidth / 2,
        y: cy - 6,
        size: 6.5,
        font,
        color: COLORS.muted,
      });
    } else {
      page.drawEllipse({
        x: cx,
        y: cy,
        xScale: radius - thickness / 2,
        yScale: radius - thickness / 2,
        borderColor: rgb(226 / 255, 232 / 255, 240 / 255),
        borderWidth: thickness,
      });
      page.drawText(String(block.emptyText || "No records"), {
        x: cx - font.widthOfTextAtSize(String(block.emptyText || "No records"), 7.5) / 2,
        y: cy,
        size: 7.5,
        font: italicFont,
        color: COLORS.muted,
      });
    }

    // Legend.
    const legendX = cx + radius + 20;
    const legendRight = MARGIN.left + CONTENT_WIDTH;
    let legendY = cy + ((legendItems.length - 1) * 12) / 2;

    legendItems.forEach((slice) => {
      page.drawEllipse({
        x: legendX + 2.5,
        y: legendY + 3,
        xScale: 2.5,
        yScale: 2.5,
        color: hexColor(slice.color),
      });

      page.drawText(String(slice.label), {
        x: legendX + 9,
        y: legendY,
        size: 9,
        font,
        color: COLORS.bodyText,
      });

      const percent =
        slice.percent !== undefined && slice.percent !== null
          ? Number(slice.percent)
          : total > 0
            ? (Number(slice.value || 0) / total) * 100
            : 0;
      const value = `${slice.value} (${formatPercent(percent)})`;

      page.drawText(value, {
        x: legendRight - boldFont.widthOfTextAtSize(value, 9),
        y: legendY,
        size: 9,
        font: boldFont,
        color: COLORS.bodyText,
      });

      legendY -= 12;
    });

    y -= height;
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
    // A table may ask for a slightly smaller cell font without changing the
    // report's global density (section bars, field labels, page stamp).
    const cellSize = block.cellSize ?? density.cell;
    const cellLineHeight = density.cellLineHeight * (cellSize / density.cell);
    // A block asking for the grid gets plain white rows and black cell
    // borders; every other table keeps the zebra fill and light guides.
    const grid = block.bordered === true;
    // A table can ask for a narrower slice of the content area. Keep it
    // centred so the page margins stay balanced.
    const tableWidth = Math.min(
      CONTENT_WIDTH,
      CONTENT_WIDTH * (block.widthScale ?? 1),
    );
    const tableLeft = MARGIN.left + (CONTENT_WIDTH - tableWidth) / 2;
    const tableRight = tableLeft + tableWidth;

    // One black rule. The grid draws only the horizontal separators between
    // records — the table has no vertical rules at all, inside or outside.
    const hRule = (yPos) =>
      page.drawLine({
        start: { x: tableLeft, y: yPos },
        end: { x: tableRight, y: yPos },
        thickness: RULE_WIDTH,
        color: COLORS.rule,
      });
    const weights = headers.map((_, index) =>
      colWeights?.[index] > 0 ? colWeights[index] : 1
    );
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const widths = weights.map((weight) => (weight / weightTotal) * tableWidth);

    const xs = [];
    let cursor = tableLeft;
    widths.forEach((width) => {
      xs.push(cursor);
      cursor += width;
    });

    const padX = 3;
    // A table can ask to centre its text in non-grid cells too (the Employee
    // Data Only roster does). Grid tables already centre via drawGridCell.
    const cellX = (index, text, textFont, size) => {
      const textWidth = textFont.widthOfTextAtSize(text, size);
      if (!block.centerCells) return xs[index] + padX;
      return xs[index] + Math.max(padX, (widths[index] - textWidth) / 2);
    };

    const headerLines = headers.map((header, index) =>
      wrapText(String(header), widths[index] - padX * 2, boldFont, cellSize)
    );
    const maxHeaderLines = Math.max(...headerLines.map((lines) => lines.length));
    const headerHeight = maxHeaderLines * cellLineHeight + 6;

    // A grid cell is centred: horizontally inside its column, and as a block
    // vertically inside the row when the value wraps onto several lines.
    const drawGridCell = ({
      text,
      index,
      textFont,
      size,
      yTop,
      height,
      lineIndex,
      lineCount,
      color,
    }) => {
      page.drawText(text, {
        x:
          xs[index] +
          (widths[index] - textFont.widthOfTextAtSize(text, size)) / 2,
        y:
          yTop -
          height / 2 +
          ((lineCount - 1) / 2 - lineIndex) * cellLineHeight -
          size * 0.26,
        size,
        font: textFont,
        color,
      });
    };

    const drawHeader = () => {
      page.drawRectangle({
        x: tableLeft,
        y: y - headerHeight,
        width: tableWidth,
        height: headerHeight,
        color: COLORS.sectionBg,
      });

      headers.forEach((header, index) => {
        const lines = headerLines[index];

        lines.forEach((line, lineIndex) => {
          if (grid) {
            drawGridCell({
              text: line,
              index,
              textFont: boldFont,
              size: cellSize,
              yTop: y,
              height: headerHeight,
              lineIndex,
              lineCount: lines.length,
              color: COLORS.sectionText,
            });
            return;
          }

          page.drawText(line, {
            x: cellX(index, line, boldFont, cellSize),
            y:
              y -
              headerHeight +
              4 +
              ((block.topAlignCells ? maxHeaderLines : lines.length) - 1 - lineIndex) *
                cellLineHeight,
            size: cellSize,
            font: boldFont,
            color: COLORS.sectionText,
          });
        });
      });

      // The header keeps its navy fill, framed by horizontal rules only.
      if (grid) {
        hRule(y);
        hRule(y - headerHeight);
      }

      y -= headerHeight;
    };

    if (y - headerHeight < MARGIN.bottom) {
      await addPage();
    }

    drawHeader();

    for (const [rowIndex, values] of rows.entries()) {
      const cellLines = values.map((value, index) =>
        wrapText(String(value ?? ""), widths[index] - padX * 2, font, cellSize)
      );
      const maxLines = Math.max(...cellLines.map((lines) => lines.length));
      const rowHeight = maxLines * cellLineHeight + 5;

      if (y - rowHeight < MARGIN.bottom) {
        await addPage();
        drawHeader();
      }

      // The grid style has no zebra fill: every record sits on plain white,
      // separated only by its black rules.
      if (!grid && rowIndex % 2 === 0) {
        page.drawRectangle({
          x: tableLeft,
          y: y - rowHeight,
          width: tableWidth,
          height: rowHeight,
          color: COLORS.zebra,
        });
      }

      values.forEach((value, index) => {
        const lines = cellLines[index];

        lines.forEach((line, lineIndex) => {
          if (grid) {
            drawGridCell({
              text: line,
              index,
              textFont: font,
              size: cellSize,
              yTop: y,
              height: rowHeight,
              lineIndex,
              lineCount: lines.length,
              color: COLORS.bodyText,
            });
            return;
          }

          page.drawText(line, {
            x: cellX(index, line, font, cellSize),
            y:
              y -
              rowHeight +
              3 +
              ((block.topAlignCells ? maxLines : lines.length) - 1 - lineIndex) *
                cellLineHeight,
            size: cellSize,
            font,
            color: COLORS.bodyText,
          });
        });

        if (!grid && index > 0) {
          page.drawLine({
            start: { x: xs[index], y: y - rowHeight },
            end: { x: xs[index], y },
            thickness: 0.5,
            color: COLORS.grid,
          });
        }
      });

      if (grid) {
        hRule(y - rowHeight);
      } else {
        page.drawLine({
          start: { x: tableLeft, y: y - rowHeight },
          end: { x: tableRight, y: y - rowHeight },
          thickness: 0.5,
          color: COLORS.grid,
        });
      }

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
      // A section heading (the upcoming month) wears the section bar; a
      // record heading (an employee's own name) stays plain bold. A plain
      // heading is uppercase only when it asks for it (e.g. CURRENT MONTH).
      if (block.section) drawSection(block.text, { uppercase: true });
      else drawTitle(block.text, { uppercase: block.uppercase === true });
      continue;
    }

    // The report's headline. It only belongs at the top of a page.
    if (block.kind === "title") {
      if (y < topY - 1) await addPage();
      drawReportTitle(block);
      continue;
    }

    // Summary cards and rings carry their own section bar, so a block never
    // starts with its heading at the foot of a page.
    if (block.kind === "stats" || block.kind === "doughnut") {
      const reserve =
        (block.title ? density.sectionBand + density.sectionGap : 0) +
        (block.note ? 13 : 0) +
        (block.kind === "stats" ? 44 : 74);

      if (y - reserve < MARGIN.bottom) {
        await addPage();
      }

      if (block.title) drawSection(block.title);
      if (block.note) drawNote(block.note);

      if (block.kind === "stats") {
        await drawStats(block);
      } else {
        await drawDoughnut(block);
      }

      y -= density.fieldsGap;
      continue;
    }

    // A table carries its name as plain bold text, not a band — unless the
    // block asks for the band (the dashboard's sections do).
    if (block.kind === "table") {
      // A document built from several tables (the Archive's employees, then
      // its contracts) starts a table that asked for it on a fresh page.
      if (block.pageBreakBefore && y < topY - 1) {
        await addPage();
      }

      const reserve =
        (block.title ? density.sectionBand + density.sectionGap : 0) +
        (block.note ? 13 : 0) +
        density.cellLineHeight +
        10;

      if (y - reserve < MARGIN.bottom) {
        await addPage();
      }

      if (block.title) {
        if (block.band) drawSection(block.title);
        else drawTitle(block.title);
      }
      if (block.note) drawNote(block.note);

      if (!(block.rows || []).length && block.emptyText) {
        const emptySize = (block.cellSize ?? density.cell) + 1;
        page.drawText(String(block.emptyText), {
          x: MARGIN.left,
          y: y - emptySize,
          size: emptySize,
          font: italicFont,
          color: COLORS.muted,
        });
        y -= 20;
        continue;
      }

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

  pages.forEach((current) => {
    current.setSize(A4.width, A4.height);
    drawAgencyFooter(current, font);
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
    const saved = await savePDFBlob(blob, fileName);
    if (saved === "canceled") {
      return null;
    }
  }

  return blob;
}
