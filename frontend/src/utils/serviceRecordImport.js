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
 *     the employment-status lookup (unknown ones get auto-created)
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
  "place of assignment": "station",
  "station/place of assignment": "station",
  "office entity/division": "station",
  "office entity": "station",
  "w/o pay": "leaveWithoutPay",
  "w/oPAY": "leaveWithoutPay",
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
  const key = String(raw ?? "").toLowerCase().replace(/\s+/g, " ").trim();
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

/** Split one line into cells. TSV (tabs) is split raw — Excel clipboard data
 * has no quoting convention, so a literal " (ditto mark) in a cell must not
 * be mistaken for a quoted field. CSV honors "quoted,commas" (RFC 4180). */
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

/**
 * Parse raw tabular text into { rows, unmapped } where rows are
 * AddServiceRecordForm-shaped objects and unmapped lists status names that
 * were not found in the provided statusOptions (for auto-creation).
 *
 * @param {string} text clipboard TSV or CSV content
 * @param {Array<{value:*, label:string}>} statusOptions current status options
 */
export function parseServiceRecordText(text, statusOptions = []) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");

  if (lines.length < 2) {
    throw new Error("Paste at least a header row and one record row.");
  }

  // Excel/Word tables come through as tab-separated; CSV uses commas.
  const headerDelimiter = lines[0].includes("\t") ? "\t" : ",";
  const headerCells = splitLine(lines[0], headerDelimiter);
  let columnMap = headerCells.map((cell) => normalizeHeader(cell));

  const mappedCount = columnMap.filter(Boolean).length;
  if (mappedCount < 3) {
    // Headerless paste: if the first line looks like DATA (date in the first
    // cell), assume the canonical template column order instead of failing —
    // Excel selections often skip the header row.
    const firstCell = String(headerCells[0] ?? "").trim();
    const looksLikeDate = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(firstCell)
      || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(firstCell);
    const canonical = ["dateFrom", "dateTo", "designation", "status", "salary", "station", "leaveWithoutPay", "separation"];
    if (looksLikeDate && headerCells.length >= 6) {
      columnMap = canonical.slice(0, Math.max(headerCells.length, 6)).map((field) => field);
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

  for (const line of lines.slice(1)) {
    const cells = splitLine(line, headerDelimiter);
    if (cells.every((cell) => !cell)) continue;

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
      const cell = cleanCell(cells[index]);
      if (cell) hasContent = true;

      if (field === "dateFrom") {
        row.dateFrom = toDateValue(cell);
      } else if (field === "dateTo") {
        row.dateTo = toDateValue(cell);
      } else if (field === "designation") {
        row.designation = cell || carry.designation;
      } else if (field === "status") {
        row.status = cell || carry.status;
      } else if (field === "salary") {
        if (!cell) {
          // Blank or ditto cell: same salary as the row above.
          row.salary = carry.salary;
        } else {
          // Keep it a string — the form grid edits salaries as text.
          const parsedSalary = parseSalary(cell);
          row.salary = parsedSalary === null ? "" : String(parsedSalary);
        }
      } else if (field === "station") {
        row.station = cell || carry.station;
      } else if (field === "leaveWithoutPay") {
        // Normalize lowercase ditto artifacts like "none" to the canonical "None".
        row.leaveWithoutPay = cell ? (cell.toLowerCase() === "none" ? "None" : cell) : (carry.leaveWithoutPay || "None");
      } else if (field === "separation") {
        row.separation = cell;
        if (isOriginalAppointmentRemark(cell) && !firstOaAssigned) {
          row.isOriginalAppointment = true;
          firstOaAssigned = true;
        }
      }
    });

    if (!hasContent) continue;

    // Update carry-forward values for the next row.
    carry = {
      designation: row.designation || carry.designation,
      status: row.status || carry.status,
      salary: row.salary || carry.salary,
      station: row.station || carry.station,
      leaveWithoutPay: row.leaveWithoutPay || carry.leaveWithoutPay,
    };

    // Resolve the status against current options; unknown values are returned
    // separately so the caller can auto-create them in one bulk call.
    if (row.status) {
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

// A bare quote (ditto mark, often typed as """ in raw CSV) means
// "same as the row above" and is treated as blank.
function cleanCell(cell) {
  const text = String(cell ?? "").trim();
  return /^"+$/.test(text) ? "" : text;
}

/** Loose date parsing: accepts M/D/YYYY, D-M-YYYY, YYYY-MM-DD, "July 2, 1995". */
function toDateValue(cell) {
  const text = String(cell ?? "").trim();
  if (!text) return "";

  // Already ISO.
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);

  const monthNames = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
  const monthIndex = (token) => {
    const index = monthNames.split("|").findIndex((m) => token.toLowerCase().startsWith(m));
    return index === -1 ? null : index + 1;
  };

  // "July 2, 1995" / "Jul 2 1995"
  const named = text.match(new RegExp(`^(\\w{3,9})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, "i"));
  if (named) {
    const month = monthIndex(named[1]);
    if (month) return toIso(Number(named[3]), month, Number(named[2]));
  }

  // Numeric d/m/y or m/d/y or y/m/d with -, /, or . separators.
  const numeric = text.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/);
  if (numeric) {
    const [a, b, c] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
    if (a > 31) return toIso(a, b, c); // Y-M-D
    if (a > 12) return toIso(c, b, a); // D/M/Y (first part must be the day)
    return toIso(c, a, b);             // M/D/Y — PH standard
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? "" : fallback.toISOString().slice(0, 10);
}

function toIso(year, month, day) {
  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}
