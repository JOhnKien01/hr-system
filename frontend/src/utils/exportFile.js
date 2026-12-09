/**
 * Escapes a value for a CSV cell: quotes it when it contains a comma,
 * double-quote, or newline, and doubles any embedded double-quotes.
 */
export function escapeCsv(value) {
  const str = String(value === null || value === undefined ? "" : value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Triggers a browser download of `rows` as a CSV file named `fileName`.
 * `headers` is an array of strings; each entry in `rows` is an array of
 * raw (unescaped) values — escaping happens here. A UTF-8 BOM is written
 * first so Excel opens non-ASCII values (peso signs, ñ, etc.) correctly.
 *
 * `headers` may be empty when the rows already carry their own header
 * block (the CSV document template) — no blank line is written then.
 */
export async function downloadCSVFile(fileName, headers = [], rows = []) {
  const lines = [
    ...(headers.length ? [headers.map(escapeCsv).join(",")] : []),
    ...rows.map((row) => row.map(escapeCsv).join(",")),
  ];

  const csv = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  return saveBlobToFile(blob, fileName);
}

// Saves `blob` to a user-chosen location when the File System Access API is
// available, so cancellation (AbortError) can be detected reliably. Falls
// back to a plain download otherwise. Returns one of:
//   "saved"      - bytes were written to the chosen file
//   "canceled"   - the user dismissed the save dialog
//   "initiated"  - a standard download was triggered (completion unknown)
//   "failed"     - writing the chosen file failed
export async function saveBlobToFile(blob, fileName) {
  if (typeof window === "undefined" || typeof window.showSaveFilePicker !== "function") {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "document";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return "initiated";
  }

  let handle;
  try {
    handle = await window.showSaveFilePicker({ suggestedName: fileName });
  } catch (err) {
    if (err && err.name === "AbortError") return "canceled";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "document";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return "initiated";
  }

  try {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "saved";
  } catch (err) {
    if (err && err.name === "AbortError") return "canceled";
    return "failed";
  }
}

// Triggers a browser download of a PDF Blob. Returns the save outcome.
export async function savePDFBlob(blob, fileName) {
  return saveBlobToFile(blob, fileName);
}

// Opens a Save dialog so the user can pick the folder/filename,
// then writes the PDF there. Falls back to doc.save() when the
// File System Access API is missing or the write fails.
export async function savePDFDocument(doc, fileName) {
  return savePDFBlob(doc.output("blob"), fileName);
}

<<<<<<< HEAD
// Shared report look & feel — one place for the header, typography,
// margins, table styling, and footer every generated report reuses.
const REPORT = {
  organization: "HR Audit System",
  margin: { left: 12, right: 12, top: 14, bottom: 16 },
  colors: {
    headerBg: [26, 60, 110],
    headerText: [255, 255, 255],
    sectionBg: [26, 60, 110],
    sectionText: [255, 255, 255],
    labelText: [26, 60, 110],
    zebra: [244, 246, 250],
    grid: [205, 212, 222],
    muted: [110, 118, 130],
  },
  titleSize: 17,
  subtitleSize: 9.5,
  sectionSize: 10,
  fieldFontSize: 8.5,
  headerFontSize: 8,
  cellFontSize: 7.5,
  lineHeight: 3.7,
  cellPadX: 1.6,
  cellPadY: 1.7,
};

/**
 * Builds and saves a titled report PDF (portrait or landscape).
 *
 * The document is composed of an ordered list of `blocks`:
 *   - { kind: "heading", text, pageBreakBefore? }
 *        a sub-title used to separate per-employee records in a report.
 *   - { kind: "fields", title?, fields: [{ label, value }] }
 *        label/value rows with wrapped values — for a detail document.
 *   - { kind: "table", title?, headers, colWeights, rows: [[value]] }
 *        a paginated table with repeating headers, per-page header
 *        re-draw, zebra striping, wrapped cells, and dynamic row heights.
 *
 * Any block may set `pageBreakBefore: true` to start on a fresh page.
 *
 * Every table cell is word-wrapped (long names, emails, addresses, plantilla
 * numbers included) — values are never truncated with an ellipsis. Pages are
 * sized/oriented by the caller: pass `format: "a4" | "a3"` and `landscape`.
 *
 * Every page gets a footer (organization + "Page X of Y"). Saving goes
 * through savePDFDocument() (folder picker with a plain-download fallback).
 *
 * Pass `save: false` to skip saving and get the PDF back as a Blob instead —
 * the export preview modal renders that Blob in an iframe.
 */
export async function drawReportPDF({
  fileName,
  title,
  subtitle = [],
  meta = [],
  blocks = [],
  landscape = false,
  format = "a4",
  organization = REPORT.organization,
  generatedAt = new Date(),
  save = true,
}) {
  const doc = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "mm",
    format,
  });

  const pageWidth = doc.getPageWidth();
  const pageHeight = doc.getPageHeight();
  const { left, right, top, bottom } = REPORT.margin;
  const usableWidth = pageWidth - left - right;
  const contentTop = () => top + 2;
  const maxY = () => pageHeight - bottom;

  // ── Title block ───────────────────────────────────────────
  let yPos = top + 4;
  doc.setFontSize(REPORT.titleSize);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(20, 33, 56);
  doc.text(String(title ?? ""), pageWidth / 2, yPos, { align: "center" });
  yPos += 7.5;

  doc.setFontSize(REPORT.subtitleSize);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...REPORT.colors.muted);
  subtitle.forEach((line) => {
    doc.text(String(line), pageWidth / 2, yPos, { align: "center" });
    yPos += 4.6;
  });
  if (subtitle.length) yPos += 1.5;

  if (meta.length) {
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(20, 33, 56);
    meta.forEach((line) => {
      doc.text(String(line), left, yPos);
      yPos += 4.4;
    });
    yPos += 3;
  }

  // ── Section heading ───────────────────────────────────────
  const drawSection = (text, y) => {
    if (y + 9 > maxY()) {
      doc.addPage();
      y = contentTop();
    }
    doc.setFillColor(...REPORT.colors.sectionBg);
    doc.setTextColor(...REPORT.colors.sectionText);
    doc.rect(left, y, usableWidth, 7.5, "F");
    doc.setFontSize(REPORT.sectionSize);
    doc.setFont("helvetica", "bold");
    doc.text(String(text).toUpperCase(), left + 2.5, y + 5.2);
    return y + 9.5;
  };

  // ── Per-record sub-title (employee name in the full-detail report) ──
  const renderHeading = (text, y) => {
    if (y + 11 > maxY()) {
      doc.addPage();
      y = contentTop();
    }
    doc.setFontSize(11.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20, 33, 56);
    doc.text(String(text), left, y + 5);
    doc.setDrawColor(...REPORT.colors.labelText);
    doc.setLineWidth(0.5);
    doc.line(left, y + 7, left + usableWidth, y + 7);
    doc.setLineWidth(0.2);
    return y + 11.5;
  };

  // ── Field document rows (label + wrapped value) ───────────
  const renderFields = (fields, y) => {
    const labelWidth = Math.min(58, usableWidth * 0.32);
    const valueWidth = usableWidth - labelWidth - 4;
    const lineHeight = REPORT.lineHeight + 0.4;

    fields.forEach(({ label, value }) => {
      const text = String(value === null || value === undefined || value === "" ? "—" : value);
      doc.setFontSize(REPORT.fieldFontSize);
      doc.setFont("helvetica", "normal");
      const lines = doc.splitTextToSize(text, valueWidth);
      const blockHeight = Math.max(5.5, lines.length * lineHeight) + 2;

      if (y + blockHeight > maxY()) {
        doc.addPage();
        y = contentTop();
      }

      doc.setFont("helvetica", "bold");
      doc.setTextColor(...REPORT.colors.labelText);
      doc.text(String(label), left, y + 3.4);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(20, 33, 56);
      lines.forEach((line, i) => {
        doc.text(line, left + labelWidth, y + 3.4 + i * lineHeight);
      });
      doc.setDrawColor(...REPORT.colors.grid);
      doc.line(left, y + blockHeight - 1.5, left + usableWidth, y + blockHeight - 1.5);
      y += blockHeight;
    });

    return y + 2;
  };

  // ── Paginated table with repeating + wrapped header ───────
  const renderTable = (block, y) => {
    const { headers, colWeights, rows } = block;
    const padX = REPORT.cellPadX;
    const padY = REPORT.cellPadY;
    const lineHeight = REPORT.lineHeight;

    // Base weights from config, but we'll adjust based on actual content.
    const weights = headers.map((_, i) => (colWeights?.[i] > 0 ? colWeights[i] : 1));
    const weightTotal = weights.reduce((sum, w) => sum + w, 0) || 1;

    // First pass: measure header text widths to establish minimum column widths.
    doc.setFontSize(REPORT.headerFontSize);
    doc.setFont("helvetica", "bold");
    const minColWidth = headers.map((h) => {
      const lines = doc.splitTextToSize(String(h), usableWidth); // unconstrained
      return Math.max(...lines.map(l => doc.getTextWidth(l))) + padX * 2;
    });

    // Also measure a sample of data rows (first 50) to inform width.
    doc.setFontSize(REPORT.cellFontSize);
    doc.setFont("helvetica", "normal");
    const dataMaxWidth = headers.map((_, i) => {
      let maxW = 0;
      for (let r = 0; r < Math.min(rows.length, 50); r++) {
        const lines = doc.splitTextToSize(String(rows[r][i] ?? ""), usableWidth);
        const w = Math.max(...lines.map(l => doc.getTextWidth(l)));
        if (w > maxW) maxW = w;
      }
      return maxW + padX * 2;
    });

    // Blend configured weight with measured needs: 40% weight, 60% measured.
    // Clamp between min (from header) and a sensible max so one long value
    // doesn't hijack the whole table.
    const MAX_COL_WIDTH = usableWidth * 0.35;
    const blendedWidth = headers.map((_, i) => {
      const weighted = (weights[i] / weightTotal) * usableWidth;
      const measured = Math.max(minColWidth[i], dataMaxWidth[i]);
      return Math.min(Math.max(weighted, measured), MAX_COL_WIDTH);
    });

    // Normalize to usableWidth.
    const totalBlended = blendedWidth.reduce((a, b) => a + b, 0);
    const colWidth = blendedWidth.map(w => (w / totalBlended) * usableWidth);

    const colX = [];
    let cursorX = left;
    colWidth.forEach((w) => { colX.push(cursorX); cursorX += w; });

    // Header row: measure wrapped lines to determine dynamic header height.
    doc.setFontSize(REPORT.headerFontSize);
    doc.setFont("helvetica", "bold");
    const headerLines = headers.map((h, i) =>
      doc.splitTextToSize(String(h), colWidth[i] - padX * 2),
    );
    const maxHeaderLines = Math.max(...headerLines.map(l => l.length), 1);
    const headerHeight = maxHeaderLines * lineHeight + padY * 2;

    const drawTableHeader = (topY) => {
      // Draw ONE continuous background for the entire header row.
      doc.setFillColor(...REPORT.colors.headerBg);
      doc.rect(left, topY, usableWidth, headerHeight, "F");

      doc.setFontSize(REPORT.headerFontSize);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...REPORT.colors.headerText);
      for (let i = 0; i < headers.length; i++) {
        const lines = headerLines[i];
        const startY = topY + headerHeight / 2 - ((lines.length - 1) * lineHeight) / 2 + 1.2;
        lines.forEach((line, li) => {
          doc.text(line, colX[i] + padX, startY + li * lineHeight);
        });
      }
      // Vertical separators between header columns.
      doc.setDrawColor(...REPORT.colors.grid);
      for (let i = 1; i < headers.length; i++) {
        doc.line(colX[i], topY, colX[i], topY + headerHeight);
      }
      return topY + headerHeight;
    };

    let rowTop = drawTableHeader(y);

    if (!rows.length) {
      doc.setFontSize(REPORT.cellFontSize);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(...REPORT.colors.muted);
      doc.text("No records to display.", left, rowTop + 5);
      return rowTop + 10;
    }

    doc.setDrawColor(...REPORT.colors.grid);

    rows.forEach((values, rowIdx) => {
      const cellLines = headers.map((_, i) =>
        doc.splitTextToSize(String(values[i] ?? ""), colWidth[i] - padX * 2),
      );
      const maxLines = cellLines.reduce((max, lines) => Math.max(max, lines.length), 1);
      const rowHeight = maxLines * lineHeight + padY * 2;

      if (rowTop + rowHeight > maxY()) {
        doc.addPage();
        rowTop = drawTableHeader(contentTop());
      }

      // Reset font/color for body rows (drawTableHeader leaves font in bold).
      doc.setFontSize(REPORT.cellFontSize);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(20, 33, 56);

      if (rowIdx % 2 === 0) {
        doc.setFillColor(...REPORT.colors.zebra);
        doc.rect(left, rowTop, usableWidth, rowHeight, "F");
      }

      for (let i = 0; i < headers.length; i++) {
        cellLines[i].forEach((line, li) => {
          doc.text(line, colX[i] + padX, rowTop + padY + (li + 1) * lineHeight - 1.2);
        });
        if (i > 0) {
          doc.line(colX[i], rowTop, colX[i], rowTop + rowHeight);
        }
      }

      doc.line(left, rowTop + rowHeight, left + usableWidth, rowTop + rowHeight);
      rowTop += rowHeight;
    });

    return rowTop + 4;
  };

  // ── Layout blocks ─────────────────────────────────────────
  blocks.forEach((block) => {
    if (block.pageBreakBefore && yPos > contentTop() + 0.5) {
      doc.addPage();
      yPos = contentTop();
    }

    if (block.kind === "heading") {
      yPos = renderHeading(block.text, yPos);
      return;
    }

    if (block.title) {
      yPos = drawSection(block.title, yPos);
    }

    if (block.kind === "fields") {
      yPos = renderFields(block.fields || [], yPos);
    } else if (block.kind === "table") {
      yPos = renderTable(block, yPos);
    }
  });

  // ── Footer: organization (left) + page numbers (center) ──
  const totalPages = doc.getNumberOfPages();
  const stamp = generatedAt.toLocaleString();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...REPORT.colors.muted);
    doc.text(organization, left, pageHeight - 8);
    doc.text(`Generated ${stamp}`, pageWidth / 2, pageHeight - 8, { align: "center" });
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - right, pageHeight - 8, {
      align: "right",
    });
  }

  const blob = doc.output("blob");

  if (!save) return blob;

  const saved = await savePDFDocument(doc, fileName);
  if (saved === "canceled") return null;

  // The written document is returned as well, so an audit log can retain the
  // exact file the user received without rebuilding it.
  return blob;
}
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
