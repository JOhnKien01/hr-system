/**
 * Service record import parser.
 *
 * Converts tabular text — either pasted clipboard data (Excel/Word → TSV) or
 * an uploaded CSV — into row objects shaped for AddServiceRecordForm.
 *
 * Accepted columns (header row required, order-independent, fuzzy-matched):
 *   From, To, Designation, Status, Salary, Station, W/O Pay, Date/Cause (Remarks)
 *
 * Normalization handled here:
 *   - salaries like "60,600.00pa" / "177.36pd" → 60600 / 177.36
 *   - statuses like "Perm." / "Temporary" / "Casual" → mapped later against
 *     the employment-status lookup (unknown ones are reported back to the caller)
 *   - a Date/Cause remark of "Original Appointment" pre-ticks the OA flag
 *     on that row (only the first such row wins; the caller clears the rest)
 */

// Header aliases → canonical field keys.
const HEADER_ALIASES = {
  from: "dateFrom",
  "date from": "dateFrom",
  datefrom: "dateFrom",
  "inclusive from": "dateFrom",
  to: "dateTo",
  "date to": "dateTo",
  dateto: "dateTo",
  "inclusive to": "dateTo",
  designation: "designation",
  position: "designation",
  "position title": "designation",
  status: "status",
  "employment status": "status",
  salary: "salary",
  station: "station",
  assignment: "station",
  "place of assignment": "station",
  "station/place of assignment": "station",
  "station/ place of assignment": "station",
  "office entity/division": "station",
  "office entity": "station",
  "w/o pay": "leaveWithoutPay",
  "w/oPAY": "leaveWithoutPay",
  lwop: "leaveWithoutPay",
  "leave without pay": "leaveWithoutPay",
  "l/v abs": "leaveWithoutPay",
  "date/cause": "separation",
  "date / cause": "separation",
  separation: "separation",
  "separation date/cause": "separation",
  remarks: "separation",
  remark: "separation",
};

// Remarks that mark a row as the Original Appointment — the handwritten form
// uses several shorthand variants ("Original Appointment", "Orig. Appt.", ...).
export const OA_REMARK_PATTERN = /^(?:original\s+appointment|orig\.?\s*(?:appointment|appt\.?|app\.?))$/i;

export function isOriginalAppointmentRemark(text) {
  return OA_REMARK_PATTERN.test(String(text ?? '').trim());
}

function normalizeHeader(raw) {
  // Normalize whitespace and remove spaces around slashes so
  // "Station/ Place of Assignment" matches the alias "station/place of assignment".
  const key = String(raw ?? "").toLowerCase().replace(/\s+/g, " ").trim().replace(/\s*\/\s*/g, "/");
  return HEADER_ALIASES[key] || null;
}

/** "60,600.00pa" → 60600 ; "177.36 pd" → 177.36 ; garbage → null */
export function parseSalary(input) {
  if (input === null || input === undefined) return null;
  const text = String(input).replace(/,/g, "").trim();
  if (!text) return null;
  const match = text.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

function splitLine(line, delimiter) {
  if (delimiter === "\t") {
    return line.split("\t").map((cell) => cell.trim());
  }
  const cells = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

/** Parse one space-aligned data row (copied from PDFs/Word). Columns are
 * separated by runs of 2+ spaces, but data cells are often wider than their
 * headers, so header positions cannot be reused. Instead the row is anchored
 * on its structure: cell 0 is the From date, cell 1 the To date, the last
 * cell the separation cause, and the salary is the first numeric cell in
 * between. Cells left of the salary map to designation/status, cells right
 * of it to station/leave-without-pay. Missing trailing cells stay blank so
 * columns never shift left. */
function parseSpaceRow(line, salaryIndexHint = -1) {
  const cells = line.split(/\s{2,}/).map((cell) => cell.trim());
  const dateFrom = cells[0] ?? "";
  const dateTo = cells[1] ?? "";
  const rest = cells.slice(2);

  let separation = "";
  let middle = rest;
  if (rest.length > 3) {
    separation = rest[rest.length - 1];
    middle = rest.slice(0, -1);
  }

  const salaryIndex = middle.findIndex((cell) => (
    /^\d[\d,]*(?:\.\d+)?\s*(?:pa|pd|annum)?\.?$/i.test(cell)
  ));
  // When the salary cell is a ditto mark there is no numeric cell to anchor
  // on, so reuse the previous row's salary position to keep the columns
  // aligned. Only trust the hint when it points at a quote or a number.
  const hinted = salaryIndexHint >= 0 && salaryIndexHint < middle.length
    && (/^"+$/.test(middle[salaryIndexHint]) || /^\d/.test(middle[salaryIndexHint]));
  const resolvedSalaryIndex = salaryIndex >= 0 ? salaryIndex : (hinted ? salaryIndexHint : -1);
  const salary = resolvedSalaryIndex >= 0 ? middle[resolvedSalaryIndex] : "";
  const before = salaryIndex >= 0 ? middle.slice(0, salaryIndex) : middle.slice(0, 2);
  const after = salaryIndex >= 0 ? middle.slice(salaryIndex + 1) : [];

  return {
    dateFrom,
    dateTo,
    designation: before[0] ?? "",
    status: before[1] ?? "",
    salary,
    station: after[0] ?? "",
    leaveWithoutPay: after[1] ?? "",
    separation,
    _salaryIndex: resolvedSalaryIndex,
  };
}

/**
 * Parse raw tabular text into { rows, unmapped } where rows are
 * AddServiceRecordForm-shaped objects and unmapped lists status names that
 * were not found in the provided statusOptions (for auto-creation).
 *
 * @param {string} text clipboard TSV or CSV content
 * @param {Array<{value:*, label:string}>} statusOptions current status options
 */
export function parseServiceRecordText(text, statusOptions = []) {
  // Merge wrapped lines: a line that does not start with a date (or a ditto
  // mark) belongs to the previous row — PDF/Word copies often wrap cells.
  const lines = [];
  // Split on \r\n, \n, and lone \r (some PDF copies use carriage returns only).
  for (const rawLine of String(text ?? "").split(/\r\n|\n|\r/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    // Strip wrapping quotes so a quoted CSV first cell still reads as a date.
    const firstCell = trimmed.split(/\t|,|\s{2,}/)[0].trim().replace(/^"+|"+$/g, "").trim();
    // A line starts a new row when the first cell is a date, a month name,
    // a ditto mark, a recognized column header (so multi-line headers aren’t
    // merged into the previous row), or contains an embedded date (e.g.
    // "records 07/03/1995” — a copy artifact).
    const startsNewRow = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(firstCell)
      || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(firstCell)
      || /^"+$/.test(firstCell)
      || normalizeHeader(firstCell) !== null
      || extractDate(firstCell) !== null;
    if (!startsNewRow && lines.length > 0) {
      lines[lines.length - 1] += ` ${trimmed}`;
    } else {
      lines.push(trimmed);
    }
  }

  if (lines.length < 2) {
    throw new Error("Paste at least a header row and one record row.");
  }

  // Excel/Word tables come through as tab-separated; CSV uses commas;
  // PDF/Word copies arrive as space-aligned columns.
  const headerDelimiter = lines[0].includes("\t")
    ? "\t"
    : lines[0].includes(",")
      ? ","
      : /\s{2,}/.test(lines[0])
        ? " "
        : ",";
  const isSpaceAligned = headerDelimiter === " ";
  let headerCells;
  if (isSpaceAligned) {
    headerCells = lines[0].split(/\s{2,}/).map((cell) => cell.trim());
  } else {
    headerCells = splitLine(lines[0], headerDelimiter);
  }
  let columnMap = headerCells.map((cell) => normalizeHeader(cell));

  // Skip super-header rows (e.g. "SERVICES  RECORD OF APPOINTMENT …")
  // by scanning the first few lines for one with ≥3 recognized column names.
  // The real column headers may appear on line 2 or 3, after branding rows
  // like "SERVICES  …" and sub-headings like "(Inclusive Dates)".
  for (let i = 0; i < Math.min(lines.length, 5); i++) {
    const testCells = isSpaceAligned
      ? lines[i].split(/\s{2,}/).map((c) => c.trim())
      : splitLine(lines[i], headerDelimiter);
    const testMap = testCells.map((cell) => normalizeHeader(cell));
    if (testMap.filter(Boolean).length >= 3) {
      if (i > 0) lines.splice(0, i);
      headerCells = testCells;
      columnMap = testMap;
      break;
    }
  }

  // A headerless paste whose first line is data must keep that line as a
  // record — otherwise the first row of a copied selection is silently lost.
  let firstLineIsData = false;
  const mappedCount = columnMap.filter(Boolean).length;
  if (mappedCount < 3) {
    // Headerless paste: if the first line looks like DATA (date in the first
    // cell), assume the canonical template column order instead of failing —
    // Excel selections often skip the header row.
    const firstCell = String(headerCells[0] ?? "").trim();
    const looksLikeDate = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(firstCell)
      || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(firstCell)
      || extractDate(firstCell) !== null;
    const canonical = ["dateFrom", "dateTo", "designation", "status", "salary", "station", "leaveWithoutPay", "separation"];
    if (looksLikeDate && headerCells.length >= 6) {
      columnMap = canonical.slice(0, Math.max(headerCells.length, 6)).map((field) => field);
      firstLineIsData = true;
    } else {
      throw new Error(
        "Could not recognize the columns. Include the header row (From, To, Designation, ...) or keep the template column order."
      );
    }
  }

  const knownStatuses = new Map(
    statusOptions.map((option) => [option.label.trim().toLowerCase(), option])
  );
  // Fuzzy-match a raw status token ("Perm.", "Temp", "Permanent") against the
  // known options: strips trailing periods, then tries exact and prefix match.
  const matchStatus = (raw) => {
    const token = String(raw ?? "").trim().toLowerCase().replace(/\.+$/, "");
    if (!token) return null;
    if (knownStatuses.has(token)) return knownStatuses.get(token);
    for (const [name, option] of knownStatuses) {
      if (name.startsWith(token) || token.startsWith(name)) return option;
    }
    return null;
  };

  const unmappedStatuses = new Set();
  const rows = [];
  let firstOaAssigned = false;

  // The template style uses empty cells ("") as fill-down: a blank
  // Designation/Status/Salary/Station/W-O-Pay means "same as the row above",
  // the way continuing appointments are encoded on the paper form. Dates and
  // separation remarks are never carried down.
  let carry = { designation: "", status: "", salary: "", station: "", leaveWithoutPay: "None" };
  let lastSalaryIndex = -1;
  let lastDates = { dateFrom: "", dateTo: "" };

  for (const line of firstLineIsData ? lines : lines.slice(1)) {
    const spaceRow = isSpaceAligned ? parseSpaceRow(line, lastSalaryIndex) : null;
    const cells = isSpaceAligned ? [] : splitLine(line, headerDelimiter);
    if (isSpaceAligned) {
      if (Object.values(spaceRow).every((cell) => !cell)) continue;
      if (spaceRow._salaryIndex >= 0) lastSalaryIndex = spaceRow._salaryIndex;
    } else if (cells.every((cell) => !cell)) {
      continue;
    }

    const row = {
      dateFrom: "",
      dateTo: "",
      designation: "",
      status: "",
      salary: "",
      station: "",
      leaveWithoutPay: "None",
      separation: "",
      isOriginalAppointment: false,
      _unmappedStatus: false,
    };
    let hasContent = false;

    columnMap.forEach((field, index) => {
      if (!field) return;
      const rawCell = isSpaceAligned ? spaceRow[field] : cells[index];
      const cell = cleanCell(rawCell);
      // A ditto mark is content even though it cleans to "" — the row must
      // survive so it can inherit the carried-forward values.
      if (cell || String(rawCell ?? "").trim()) hasContent = true;

      if (field === "dateFrom") {
        // A ditto mark in a date column means "same dates as the row above".
        row.dateFrom = /^"+$/.test(String(rawCell ?? "").trim())
          ? lastDates.dateFrom
          : toDateValue(cell);
      } else if (field === "dateTo") {
        row.dateTo = /^"+$/.test(String(rawCell ?? "").trim())
          ? lastDates.dateTo
          : toDateValue(cell);
      } else if (field === "designation") {
        // Only an explicit ditto mark inherits; a blank cell stays blank.
        row.designation = isDitto(rawCell) ? carry.designation : cell;
      } else if (field === "status") {
        row.status = isDitto(rawCell) ? carry.status : cell;
      } else if (field === "salary") {
        if (isDitto(rawCell)) {
          // Ditto mark: same salary as the row above.
          row.salary = carry.salary;
        } else if (!cell) {
          row.salary = "";
        } else {
          // Keep it a string — the form grid edits salaries as text.
          const parsedSalary = parseSalary(cell);
          row.salary = parsedSalary === null ? "" : String(parsedSalary);
        }
      } else if (field === "station") {
        row.station = isDitto(rawCell) ? carry.station : cell;
      } else if (field === "leaveWithoutPay") {
        if (isDitto(rawCell)) {
          row.leaveWithoutPay = carry.leaveWithoutPay || "None";
        } else {
          // Normalize lowercase artifacts like "none" to the canonical "None".
          row.leaveWithoutPay = cell ? (cell.toLowerCase() === "none" ? "None" : cell) : "None";
        }
      } else if (field === "separation") {
        row.separation = cell;
        if (isOriginalAppointmentRemark(cell) && !firstOaAssigned) {
          row.isOriginalAppointment = true;
          firstOaAssigned = true;
        }
      }
    });

    if (!hasContent) continue;

    if (row.dateFrom || row.dateTo) {
      lastDates = { dateFrom: row.dateFrom, dateTo: row.dateTo };
    }

    // Update carry-forward values for the next row.
    carry = {
      designation: row.designation || carry.designation,
      status: row.status || carry.status,
      salary: row.salary || carry.salary,
      station: row.station || carry.station,
      leaveWithoutPay: row.leaveWithoutPay || carry.leaveWithoutPay,
    };

    // Resolve the status against current options; unknown values are returned
    // separately so the caller can tell the user to correct the import.
    if (row.status && !isDitto(row.status)) {
      const match = matchStatus(row.status);
      if (match) {
        row.employmentStatusId = match.value;
      } else {
        row.employmentStatusId = "";
        row._unmappedStatus = true;
        row._rawStatus = row.status.trim();
        unmappedStatuses.add(row.status.trim());
      }
    } else {
      row.employmentStatusId = "";
    }
    delete row.status;

    rows.push(row);
  }

  if (rows.length === 0) {
    throw new Error("No record rows found below the header.");
  }

  return { rows, unmappedStatuses: [...unmappedStatuses] };
}

/** Extract a date token (M/D/YYYY, D-M-YYYY, etc.) from text that may
 * have a copy-artifact prefix such as "records 07/03/1995". */
function extractDate(text) {
  const match = String(text ?? "").trim().match(/\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/);
  return match ? match[0] : null;
}

// A bare quote (ditto mark, often typed as """ in raw CSV) means
// "same as the row above" and is treated as blank.
function cleanCell(cell) {
  const text = String(cell ?? "").trim();
  return /^"+$/.test(text) ? "" : text;
}

/** True when the raw cell is a ditto mark ("), whitespace-wrapped or not. */
function isDitto(cell) {
  return /^"+$/.test(String(cell ?? "").trim());
}

/** Loose date parsing: standard MM-DD-YYYY (also MM-DD-YY, MM/DD/YYYY, etc.). */
export function toDateValue(cell) {
  const text = String(cell ?? "").trim();
  if (!text) return "";

  // "present" means the appointment is open-ended — stored as an empty To date.
  if (/^(?:present|current|now)$/i.test(text)) return "";

  // Already ISO.
  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return toIso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const monthNames = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
  const monthIndex = (token) => {
    const index = monthNames.split("|").findIndex((m) => token.toLowerCase().startsWith(m));
    return index === -1 ? null : index + 1;
  };

  // "July 2, 1995" / "Jul 2 1995" / "July 2 1995"
  const named = text.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/i);
  if (named) {
    const month = monthIndex(named[1]);
    if (month) return toIso(Number(named[3]), month, Number(named[2]));
  }

  // Numeric dates are interpreted as MM-DD-YYYY (PH standard).
  const numeric = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (numeric) {
    const month = Number(numeric[1]);
    const day = Number(numeric[2]);
    const year = Number(numeric[3]);
    return toIso(year, month, day);
  }

  // YYYY/MM/DD or YYYY.MM.DD.
  const ymd = text.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (ymd) {
    return toIso(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  }

  // If the text has a leading prefix (e.g. "records 07/03/1995" — a copy
  // artifact from PDF/Word), extract the embedded date portion.
  const embedded = extractDate(text);
  if (embedded && embedded !== text) return toDateValue(embedded);

  // Avoid native Date parsing for ambiguous numeric dates.
  return "";
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function normalizeTwoDigitYear(year) {
  if (year >= 100) return year;
  // Historical context: 00-49 -> 2000s, 50-99 -> 1900s.
  return year < 50 ? 2000 + year : 1900 + year;
}

function toIso(year, month, day) {
  year = normalizeTwoDigitYear(Number(year));
  month = Number(month);
  day = Number(day);
  if (!year || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}
