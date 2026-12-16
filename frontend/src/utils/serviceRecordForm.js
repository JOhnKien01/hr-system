// The official Service Record form (public/templates/SERVICE RECORD-template.pdf)
// filled with a record's details.
//
// The template IS the document: its letterhead, logos, headings, ruled
// blanks, record table and signature block are already on the page, so the
// export only draws the dynamic values on top of it.
//
// Coordinates below use the official template's original page space.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { formatDisplayDate } from "./date.js";
import { fetchTemplateBuffer } from "./templateXLSX.js";
import { maidenNameForExport } from "./employeeExport.js";
import { getExportDefaults } from "./exportDefaults.js";

export const SERVICE_RECORD_TEMPLATE_NAME = "SERVICE RECORD-template.pdf";

// The official form is 612 x 936 points and is scaled uniformly to A4.
const PAGE = {
  width: 595.28,
  height: 841.89,
  sourceWidth: 612,
  sourceHeight: 936,
};
PAGE.scale = PAGE.height / PAGE.sourceHeight;
PAGE.offsetX = (PAGE.width - PAGE.sourceWidth * PAGE.scale) / 2;

const FORM = {
  names: [
    { left: 108.5, right: 216.3 },
    { left: 216.3, right: 335.3 },
    { left: 335.3, right: 431.6 },
  ],
  nameBaseline: 803,
  labelBaseline: 787.9,
  birthFields: [
    { left: 120.5, right: 200.2 },
    { left: 252.2, right: 405.8 },
  ],
  birthBaseline: 768,
  // The blank beside the Middle Name, above the "(If married woman...)" note.
  maidenName: { left: 431.6, right: 558 },
  fieldSize: 9.4,
  middleNameLabel: { x: 335.3, y: 786, width: 96.3, height: 16 },
  middleNameUnderline: { left: 335.3, right: 431.6, y: 797.03 },
  certificationDate: { x: 110.9, y: 85.6, size: 9.4, placeholder: "August 05, 2026" },
  signatoryName: { x: 314.4, y: 85.6, size: 9.4, placeholder: "AIRA TERRESSA V. BATAC" },
  signatoryPosition: {
    x: 278.2,
    y: 74.1,
    size: 9.4,
    placeholder: "OIC Chief, Human Resource Management Section",
  },
  footer: {
    left: 54,
    right: 558,
    gap: 12,
    paragraphSize: 9.4,
    paragraphLineHeight: 11,
    paragraphToHeadingGap: 22,
    headingSize: 9.4,
    headingToFieldsGap: 31,
    signatoryPositionGap: 11.5,
    bottomMargin: 24,
    dateLabelX: 54,
    dateLine: { left: 108.5, right: 216.6 },
    signatoryLine: { left: 261.9, right: 486.6 },
  },
  table: {
    columns: [54, 112, 165, 236, 280, 354, 435, 486, 558],
    headerTop: 690.13,
    headerMiddle: 650.88,
    bodyTop: 628.53,
    bottom: 174,
    minRowHeight: 11.4,
    baselineOffset: 8.3,
    size: 8,
    lineHeight: 9.6,
  },
};

// The agency contact footer the Personal Information and Leave Record PDFs
// carry. It uses the record table's own edges and sits below the certification
// block; A4 points are converted into the template's coordinate space because
// the page transform is applied after every page is drawn.
const AGENCY_FOOTER = {
  size: 8.04,
  firstY: 47.4,
  secondY: 38.28,
  left: "A7 Swamp, 3K Building",
  center: "Regional Director",
  right: "(074) 661 1481",
  second: "Betag, La Trinidad, Benguet",
};

const drawAgencyFooter = (page, font) => {
  const size = AGENCY_FOOTER.size / PAGE.scale;
  const toFormX = (x) => (x - PAGE.offsetX) / PAGE.scale;
  const left = PAGE.offsetX + PAGE.scale * FORM.table.columns[0];
  const right = PAGE.offsetX + PAGE.scale * FORM.table.columns.at(-1);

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
      x: toFormX(x),
      y: y / PAGE.scale,
      size,
      font,
      color: rgb(0, 0, 0),
    });
  };

  place(AGENCY_FOOTER.left, "left", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.center, "center", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.right, "right", AGENCY_FOOTER.firstY);
  place(AGENCY_FOOTER.second, "left", AGENCY_FOOTER.secondY);
};

const safe = (value) => (value === null || value === undefined ? "" : String(value));
const birthDateText = (value) => {
  const text = safe(value);
  const isoDate = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(text);
  return isoDate ? isoDate[1] : text;
};

const currentDateInputValue = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
};

// The signatory defaults come from Settings → Auto Fill, so the HR officer
// only types over them when a document needs someone else. Getters keep every
// caller (and the export) reading the latest saved values.
export const SERVICE_RECORD_DEFAULTS = {
  get signatoryName() {
    return getExportDefaults().serviceRecordSignatoryName;
  },
  get signatoryPosition() {
    return getExportDefaults().serviceRecordSignatoryPosition;
  },
};

// The details the HR officer can edit before the form is written. They
// start from the record's own values.
export function createServiceRecordDetails(record = {}) {
  return {
    familyName: safe(record.last_name),
    givenName: safe(record.first_name),
    middleName: safe(record.middle_name),
    dateOfBirth: birthDateText(record.date_of_birth),
    placeOfBirth: safe(record.birthplace).trim(),
    certificationDate: currentDateInputValue(),
    signatoryName: safe(record.signatory_name) || SERVICE_RECORD_DEFAULTS.signatoryName,
    signatoryPosition:
      safe(record.signatory_position) || SERVICE_RECORD_DEFAULTS.signatoryPosition,
  };
}

// The fields the form shows, in the order they appear.
export const SERVICE_RECORD_DETAIL_FIELDS = [
  { key: "familyName", label: "Family Name", group: "Name" },
  { key: "givenName", label: "Given Name", group: "Name" },
  { key: "middleName", label: "Middle Name", group: "Name" },
  { key: "dateOfBirth", label: "Date of Birth", group: "Date & Place", type: "date" },
  { key: "placeOfBirth", label: "Place of Birth", group: "Date & Place" },
  { key: "certificationDate", label: "Date Certified", group: "Certification", type: "date" },
  { key: "signatoryName", label: "Certified Correct By", group: "Certification" },
  { key: "signatoryPosition", label: "Signatory Position", group: "Certification" },
];

// The eight values of one record row, in the table's column order.
function rowValues(record) {
  return [
    safe(record.date_from),
    record.date_to ? safe(record.date_to) : "Present",
    safe(record.designation),
    safe(record.status || record.employment_status_name),
    record.salary === null || record.salary === undefined || String(record.salary).trim() === ""
      ? ""
      : `${String(record.salary).trim()} pa`,
    safe(record.station || record.station_name),
    safe(record.leave_without_pay) === "" ? "None" : safe(record.leave_without_pay),
    Number(record.is_original_appointment)
      ? "Original Appointment"
      : safe(record.separation_cause),
  ];
}

function hasServiceRecordData(record) {
  const visibleValues = [
    record.date_from,
    record.date_to,
    record.designation,
    record.status,
    record.employment_status_name,
    record.salary,
    record.station,
    record.station_name,
    record.leave_without_pay,
    record.separation_cause,
  ];

  return (
    visibleValues.some(
      (value) => value !== null && value !== undefined && String(value).trim() !== "",
    ) || Number(record.is_original_appointment) > 0
  );
}

/**
 * Draws the official Service Record form with the record's details.
 *
 * `details` are the edited values (see createServiceRecordDetails), the
 * service records fill the table, and the template's own branding and
 * layout stay exactly as issued.
 */
export async function buildServiceRecordPDF(
  record = {},
  serviceRecords = [],
  details = {},
  { templateBytes = null } = {},
) {
  serviceRecords = Array.isArray(serviceRecords) ? serviceRecords : [];
  const bytes = templateBytes ?? (await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME));
  const pdfDoc = await PDFDocument.load(bytes);

  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const boldFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

  const values = {
    ...createServiceRecordDetails(record),
    ...(details || {}),
    // A detail loaded before Personal Information changed can still hold the
    // old (or blank) birthplace — the saved record wins when it is empty.
    placeOfBirth: safe(details?.placeOfBirth).trim() || safe(record.birthplace).trim(),
    signatoryName: details?.signatoryName ?? SERVICE_RECORD_DEFAULTS.signatoryName,
    signatoryPosition:
      details?.signatoryPosition ?? SERVICE_RECORD_DEFAULTS.signatoryPosition,
  };

  // Writes a value into a blank: the template prints its placeholder in the
  // blank, so the blank is covered in white first and the value is written
  // on the same baseline — the ruled line under it stays.
  const write = (page, text, at, { bold = false, size = at.size } = {}) => {
    const value = safe(text);
    if (!value) return;

    const face = bold ? boldFont : font;
    const placeholderWidth = at.placeholder
      ? at.placeholder.length * at.size * 0.5
      : 0;
    const width = Math.max(placeholderWidth, face.widthOfTextAtSize(value, size)) + 6;

    page.drawRectangle({
      x: at.x - 3,
      y: at.y + 0.5,
      width,
      height: size + 2,
      color: rgb(1, 1, 1),
    });

    page.drawText(value, {
      x: at.x,
      y: at.y,
      size,
      font: face,
      color: rgb(0, 0, 0),
    });
  };

  const pages = pdfDoc.getPages();
  const firstPage = pages[0];
  const drawField = (page, text, field, baseline, { centered = true, minSize = 6.5 } = {}) => {
    const value = safe(text);
    if (!value) return;

    const center = (field.left + field.right) / 2;
    const maxWidth = field.right - field.left - 8;
    let size = FORM.fieldSize;
    while (size > minSize && boldFont.widthOfTextAtSize(value, size) > maxWidth) {
      size -= 0.25;
    }

    const width = boldFont.widthOfTextAtSize(value, size);
    page.drawText(value, {
      x: centered ? center - width / 2 : field.left + 3,
      y: baseline,
      size,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
  };

  const mask = (page, rect) => {
    page.drawRectangle({
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      color: rgb(1, 1, 1),
    });
  };

  const nameValues = [values.familyName, values.givenName, values.middleName];
  nameValues.forEach((value, index) =>
    drawField(firstPage, value, FORM.names[index], FORM.nameBaseline, { centered: false }),
  );
  mask(firstPage, FORM.middleNameLabel);
  firstPage.drawLine({
    start: { x: FORM.middleNameUnderline.left, y: FORM.middleNameUnderline.y },
    end: { x: FORM.middleNameUnderline.right, y: FORM.middleNameUnderline.y },
    thickness: 0.6,
    color: rgb(0, 0, 0),
  });
  firstPage.drawText("(Middle Name)", {
    x: FORM.names[2].left,
    y: FORM.labelBaseline,
    size: FORM.fieldSize,
    font,
    color: rgb(0, 0, 0),
  });

  const birthValues = [birthDateText(values.dateOfBirth), values.placeOfBirth];
  birthValues.forEach((value, index) =>
    drawField(firstPage, value, FORM.birthFields[index], FORM.birthBaseline, {
      minSize: 5.5,
    }),
  );
  // The form leaves a blank to the right of Middle Name, on the name baseline
  // and above the maiden-name note. Use it only when the record qualifies.
  drawField(firstPage, maidenNameForExport(record), FORM.maidenName, FORM.nameBaseline);
  const {
    columns,
    headerTop,
    headerMiddle,
    bodyTop,
    bottom: tableBottom,
    minRowHeight,
    baselineOffset,
    size: cellSize,
    lineHeight,
  } = FORM.table;
  const tableHeight = bodyTop - tableBottom;
  const cellWidth = (column) => columns[column + 1] - columns[column] - 6;

  const splitWord = (word, width) => {
    const chunks = [];
    let chunk = "";
    for (const character of word) {
      const candidate = chunk + character;
      if (chunk && font.widthOfTextAtSize(candidate, cellSize) > width) {
        chunks.push(chunk);
        chunk = character;
      } else {
        chunk = candidate;
      }
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  };

  const cellLines = (value, column) => {
    const width = cellWidth(column);
    const lines = [];
    let current = "";

    for (const word of String(value).split(/\s+/).filter(Boolean)) {
      const words = font.widthOfTextAtSize(word, cellSize) > width
        ? splitWord(word, width)
        : [word];
      for (const part of words) {
        const candidate = current ? `${current} ${part}` : part;
        if (font.widthOfTextAtSize(candidate, cellSize) > width && current) {
          lines.push(current);
          current = part;
        } else {
          current = candidate;
        }
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  };

  const rowHeight = (lines) =>
    Math.max(minRowHeight, baselineOffset + (lines - 1) * lineHeight + 3);
  const maxLinesForHeight = (height) =>
    Math.max(1, Math.floor((height - baselineOffset - 3) / lineHeight) + 1);
  const complianceText =
    "Issued in compliance with Executive Order No. 54 dated August 10, 1954 and in accordance with Circular No. 58 dated August 10, 1954 of the same.";
  const complianceLines = [];
  let currentComplianceLine = "";
  for (const word of complianceText.split(/\s+/)) {
    const candidate = currentComplianceLine ? `${currentComplianceLine} ${word}` : word;
    if (
      currentComplianceLine &&
      font.widthOfTextAtSize(candidate, FORM.footer.paragraphSize) >
        FORM.footer.right - FORM.footer.left
    ) {
      complianceLines.push(currentComplianceLine);
      currentComplianceLine = word;
    } else {
      currentComplianceLine = candidate;
    }
  }
  if (currentComplianceLine) complianceLines.push(currentComplianceLine);

  const footerLayout = (bodyBottom) => {
    const paragraphStartY = bodyBottom - FORM.footer.gap;
    const headingY =
      paragraphStartY -
      (complianceLines.length - 1) * FORM.footer.paragraphLineHeight -
      FORM.footer.paragraphToHeadingGap;
    const fieldBaseline = headingY - FORM.footer.headingToFieldsGap;
    const signatoryPositionY = fieldBaseline - FORM.footer.signatoryPositionGap;

    return {
      paragraphStartY,
      headingY,
      fieldBaseline,
      signatoryPositionY,
      bottom: signatoryPositionY - 4,
      fits: signatoryPositionY - 4 >= FORM.footer.bottomMargin,
    };
  };

  const drawFooter = (page, layout) => {
    complianceLines.forEach((line, index) => {
      page.drawText(line, {
        x: FORM.footer.left,
        y: layout.paragraphStartY - index * FORM.footer.paragraphLineHeight,
        size: FORM.footer.paragraphSize,
        font,
        color: rgb(0, 0, 0),
      });
    });

    const heading = "CERTIFIED CORRECT:";
    const headingWidth = boldFont.widthOfTextAtSize(heading, FORM.footer.headingSize);
    page.drawText(heading, {
      x: (FORM.footer.left + FORM.footer.right - headingWidth) / 2,
      y: layout.headingY,
      size: FORM.footer.headingSize,
      font: boldFont,
      color: rgb(0, 0, 0),
    });

    page.drawText("DATE:", {
      x: FORM.footer.dateLabelX,
      y: layout.fieldBaseline,
      size: FORM.fieldSize,
      font,
      color: rgb(0, 0, 0),
    });
    [FORM.footer.dateLine, FORM.footer.signatoryLine].forEach((line) => {
      page.drawLine({
        start: { x: line.left, y: layout.fieldBaseline - 2.5 },
        end: { x: line.right, y: layout.fieldBaseline - 2.5 },
        thickness: 0.6,
        color: rgb(0, 0, 0),
      });
    });

    write(
      page,
      formatDisplayDate(values.certificationDate) ||
        safe(values.certificationDate) ||
        FORM.certificationDate.placeholder,
      { ...FORM.certificationDate, y: layout.fieldBaseline },
      { bold: true },
    );
    write(
      page,
      values.signatoryName,
      { ...FORM.signatoryName, y: layout.fieldBaseline },
      { bold: true },
    );

    const positionWidth = font.widthOfTextAtSize(
      values.signatoryPosition,
      FORM.signatoryPosition.size,
    );
    page.drawText(values.signatoryPosition, {
      x: (FORM.footer.signatoryLine.left + FORM.footer.signatoryLine.right - positionWidth) / 2,
      y: layout.signatoryPositionY,
      size: FORM.signatoryPosition.size,
      font,
      color: rgb(0, 0, 0),
    });
  };

  const paginateRows = (records) => {
    const pagesOfRows = [[]];
    let remaining = tableHeight;

    for (const record of records) {
      if (!hasServiceRecordData(record)) continue;

      const cells = rowValues(record).map((value, column) =>
        value ? cellLines(value, column) : [],
      );
      const totalLines = Math.max(1, ...cells.map((cell) => cell.length));
      const totalHeight = rowHeight(totalLines);

      if (totalHeight <= tableHeight) {
        if (totalHeight > remaining) {
          pagesOfRows.push([]);
          remaining = tableHeight;
        }
        pagesOfRows[pagesOfRows.length - 1].push({ cells, height: totalHeight });
        remaining -= totalHeight;
        continue;
      }

      if (remaining < tableHeight) {
        pagesOfRows.push([]);
        remaining = tableHeight;
      }

      let lineOffset = 0;

      while (lineOffset < totalLines) {
        if (remaining < minRowHeight) {
          pagesOfRows.push([]);
          remaining = tableHeight;
        }

        const linesInPart = Math.min(
          totalLines - lineOffset,
          maxLinesForHeight(remaining),
        );
        const partCells = cells.map((cell) =>
          cell.slice(lineOffset, lineOffset + linesInPart),
        );
        const height = rowHeight(linesInPart);

        if (height > remaining) {
          pagesOfRows.push([]);
          remaining = tableHeight;
          continue;
        }

        pagesOfRows[pagesOfRows.length - 1].push({ cells: partCells, height });
        remaining -= height;
        lineOffset += linesInPart;
      }
    }

    return pagesOfRows;
  };

  const drawHeaderText = (page, text, left, right, y, { size = 9.4, bold = true } = {}) => {
    const face = bold ? boldFont : font;
    const width = face.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (left + right - width) / 2,
      y,
      size,
      font: face,
      color: rgb(0, 0, 0),
    });
  };

  const drawTableHeader = (page, bodyBottom) => {
    const [left, fromTo, servicesEnd, designationEnd, statusEnd, appointmentEnd, officeEnd, leaveEnd, right] =
      columns;

    drawHeaderText(page, "SERVICES", left, servicesEnd, 677);
    drawHeaderText(page, "(Inclusive Dates)", left, servicesEnd, 659, { bold: false });
    drawHeaderText(page, "RECORD OF APPOINTMENT", servicesEnd, appointmentEnd, 665);
    drawHeaderText(page, "OFFICE ENTITY/", appointmentEnd, officeEnd, 674);
    drawHeaderText(page, "DIVISION", appointmentEnd, officeEnd, 663);
    drawHeaderText(page, "L/V ABS", officeEnd, leaveEnd, 665);
    drawHeaderText(page, "SEPARATION", leaveEnd, right, 665);

    drawHeaderText(page, "From", left, fromTo, 636, { bold: false });
    drawHeaderText(page, "To", fromTo, servicesEnd, 636, { bold: false });
    drawHeaderText(page, "Designation", servicesEnd, designationEnd, 636, { bold: false });
    drawHeaderText(page, "Status", designationEnd, statusEnd, 636, { bold: false });
    drawHeaderText(page, "Salary", statusEnd, appointmentEnd, 636, { bold: false });
    drawHeaderText(page, "Station/ Place of", appointmentEnd, officeEnd, 643, {
      size: 8.5,
      bold: false,
    });
    drawHeaderText(page, "Assignment", appointmentEnd, officeEnd, 633, {
      size: 8.5,
      bold: false,
    });
    drawHeaderText(page, "W/O PAY", officeEnd, leaveEnd, 636, { bold: false });
    drawHeaderText(page, "Date/Cause", leaveEnd, right, 636, { bold: false });

    [headerTop, headerMiddle, bodyTop].forEach((y) => {
      page.drawLine({
        start: { x: left, y },
        end: { x: right, y },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
    });

    columns.forEach((x, index) => {
      const startY = [0, 2, 5, 6, 7, 8].includes(index)
        ? headerTop
        : headerMiddle;
      page.drawLine({
        start: { x, y: startY },
        end: { x, y: bodyBottom },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
    });
  };

  const drawRows = (page, rows) => {
    const bodyBottom = Math.max(
      tableBottom,
      bodyTop - rows.reduce((height, row) => height + row.height, 0),
    );

    mask(page, {
      x: 0,
      y: 0,
      width: PAGE.sourceWidth,
      height: tableBottom,
    });
    page.drawRectangle({
      x: columns[0],
      y: tableBottom,
      width: columns[columns.length - 1] - columns[0],
      height: headerTop - tableBottom,
      color: rgb(1, 1, 1),
    });
    drawTableHeader(page, bodyBottom);

    let cursor = bodyTop;
    rows.forEach(({ cells, height }) => {
      const baseline = cursor - baselineOffset;
      cells.forEach((lines, column) => {
        const cellWidthPx = columns[column + 1] - columns[column];
        lines.forEach((line, lineIndex) => {
          page.drawText(line, {
            x:
              columns[column] +
              (cellWidthPx - font.widthOfTextAtSize(line, cellSize)) / 2,
            y: baseline - lineIndex * lineHeight,
            size: cellSize,
            font,
            color: rgb(0, 0, 0),
          });
        });
      });

      cursor -= height;
      page.drawLine({
        start: { x: columns[0], y: cursor },
        end: { x: columns[columns.length - 1], y: cursor },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
    });

    if (rows.length && bodyBottom > tableBottom) {
      page.drawRectangle({
        x: columns[0] - 4,
        y: tableBottom,
        width: columns[columns.length - 1] - columns[0] + 8,
        height: bodyBottom - tableBottom,
        color: rgb(1, 1, 1),
      });
      page.drawLine({
        start: { x: columns[0], y: bodyBottom },
        end: { x: columns[columns.length - 1], y: bodyBottom },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
    }
    return bodyBottom;
  };

  const rowPages = paginateRows(serviceRecords);
  const lastRows = rowPages[rowPages.length - 1];
  const lastBodyBottom = Math.max(
    tableBottom,
    bodyTop - lastRows.reduce((height, row) => height + row.height, 0),
  );
  const lastFooterLayout = footerLayout(lastBodyBottom);
  const continuationPages = [];
  for (let index = 1; index < rowPages.length; index += 1) {
    const [page] = await pdfDoc.copyPages(pdfDoc, [0]);
    pdfDoc.addPage(page);
    continuationPages.push(page);
  }

  let footerOnlyPage = null;
  if (!lastFooterLayout.fits) {
    [footerOnlyPage] = await pdfDoc.copyPages(pdfDoc, [0]);
    pdfDoc.addPage(footerOnlyPage);
  }

  drawRows(firstPage, rowPages[0]);
  continuationPages.forEach((page, index) => {
    drawRows(page, rowPages[index + 1]);
  });
  if (footerOnlyPage) {
    mask(footerOnlyPage, {
      x: 0,
      y: tableBottom,
      width: PAGE.sourceWidth,
      height: headerTop - tableBottom,
    });
    mask(footerOnlyPage, {
      x: 0,
      y: 0,
      width: PAGE.sourceWidth,
      height: tableBottom,
    });
    drawFooter(footerOnlyPage, footerLayout(bodyTop));
  } else {
    drawFooter(
      continuationPages.at(-1) ?? firstPage,
      lastFooterLayout,
    );
  }

  pdfDoc.getPages().forEach((page) => {
    drawAgencyFooter(page, font);
    page.setSize(PAGE.width, PAGE.height);
    page.scaleContent(PAGE.scale, PAGE.scale);
    page.translateContent(PAGE.offsetX, 0);
  });

  const pdfBytes = await pdfDoc.save();

  return new Blob([pdfBytes], { type: "application/pdf" });
}
