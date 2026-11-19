import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronUp, ClipboardPaste, Flag, Pencil, Plus, Trash2, X } from "lucide-react";

import {
  getDropdownOptions,
  removeServiceRecordSeparation,
  getServiceRecordSeparation,
} from "../api/employeeApi";
import { parseServiceRecordText } from "../utils/serviceRecordImport";
import DatePicker from "./DatePicker";
import ServiceComboField from "./ServiceComboField";
import ConfirmDialog from "./ConfirmDialog";
import LoadStateMessage from "./LoadStateMessage";
import ServiceRecordAuthDialog from "./ServiceRecordAuthDialog";
import useServiceRecordAuth from "../hooks/useServiceRecordAuth";
import "../styles/components/AddServiceRecordForm.css";

let nextServiceRecordRowId = 1;

function isValidDateInput(value) {
  // Empty is valid here: blank dates are legitimate for open/legacy records.
  // Validation must not mutate the caller's value; only a trimmed copy is used
  // for the checks below.
  if (value === null || value === undefined) return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;

  // "Present" (and a few common synonyms) marks an open-ended service record.
  if (/^(present|current|now)$/i.test(trimmed)) return true;

  const normalizeTwoDigitYear = (year) => {
    year = Number(year);
    if (year >= 100) return year;
    return year < 50 ? 2000 + year : 1900 + year;
  };
  const daysInMonth = (year, month) =>
    new Date(normalizeTwoDigitYear(year), month, 0).getDate();
  const isRealDate = (year, month, day) => {
    year = normalizeTwoDigitYear(year);
    month = Number(month);
    day = Number(day);
    return (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= daysInMonth(year, month) &&
      !Number.isNaN(new Date(year, month - 1, day).getTime())
    );
  };

  const MONTHS = [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
  ];
  const monthIndex = (token) => {
    const lower = String(token || "").toLowerCase().replace(/\.$/, "");
    const idx = MONTHS.findIndex((name) => name.startsWith(lower));
    return idx === -1 ? null : idx + 1;
  };

  // ISO: YYYY-MM-DD (optionally with a time component, which is ignored for
  // the calendar check so the day is never shifted by timezone conversion).
  let match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (match) {
    return isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  // Numeric: MM-DD-YYYY / MM-DD-YY (and slash variants) � PH standard.
  match = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (match) {
    const month = Number(match[1]);
    const day = Number(match[2]);
    const year = Number(match[3]);
    return isRealDate(year, month, day);
  }

  // Numeric: YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD.
  match = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    return isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  // Named month: "July 2, 1995" / "Jul 2 1995" / "July 2 1995".
  match = trimmed.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/);
  if (match) {
    const month = monthIndex(match[1]);
    if (!month) return false;
    return isRealDate(Number(match[3]), month, Number(match[2]));
  }

  // Incomplete input while the user is still typing should not be flagged as
  // invalid yet.
  const isMonthPrefix = (token) =>
    MONTHS.some((name) => name.startsWith(String(token || "").toLowerCase()));
  const incompletePatterns = [
    /^\d{1,4}$/,
    /^\d{4}-\d{0,2}$/,
    /^\d{4}-\d{2}-\d{0,2}$/,
    /^\d{1,2}$/,
    /^\d{1,2}[-/]\d{0,2}$/,
    /^\d{1,2}[-/]\d{1,2}[-/]\d{0,4}$/,
    /^[A-Za-z]{1,9}$/,
    /^[A-Za-z]{3,9}\.?\s*\d{0,2}$/,
    /^[A-Za-z]{3,9}\.?\s+\d{1,2},?\s*\d{0,4}$/,
  ];
  if (incompletePatterns.some((pattern) => pattern.test(trimmed))) {
    // For a bare month-name token it must at least be a real month prefix.
    if (/^[A-Za-z]{1,9}$/.test(trimmed) && !isMonthPrefix(trimmed)) {
      return false;
    }
    return true;
  }

  return false;
}

const createEmptyRow = () => ({
  id: nextServiceRecordRowId++,
  dateFrom: "",
  dateTo: "",
  designation: "",
  employmentStatusId: "",
  salary: "",
  station: "",
  leaveWithoutPay: "None",
  separation: "",
  separationBeforeOA: "",
  isOriginalAppointment: false,
});

function previousDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

const createEmptyRowWithStatus = (employmentStatusId = "") => ({
  ...createEmptyRow(),
  employmentStatusId,
});

const OA_REMARK_TEXT = /^original\s+appointment$/i;

function formatSalaryInput(value) {
  if (value === null || value === undefined || String(value).trim() === "") return "";
  const numeric = Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(numeric)) return String(value);
  return numeric.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function SalaryField({ value, onChange, ariaLabel, invalid, title }) {
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef(null);
  const rawValue = value === null || value === undefined ? "" : String(value);

  useLayoutEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "34px";
    textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
  }, [value, focused]);

  return (
    <div className={`previous-service-salary-field${invalid ? " previous-service-required-field" : ""}`}>
      <span className="previous-service-salary-symbol">₱</span>
      <textarea
        ref={textareaRef}
        rows={1}
        value={focused ? rawValue : formatSalaryInput(rawValue)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const cleaned = String(event.target.value || "").replace(/[^0-9.]/g, "");
          onChange({ target: { value: cleaned } });
        }}
        aria-label={ariaLabel}
        title={title}
      />
    </div>
  );
}

function ServiceTextField({ value, onChange, ariaLabel, placeholder, invalid, title }) {
  const textareaRef = useRef(null);

  useLayoutEffect(() => {
    if (!textareaRef.current) return;

    textareaRef.current.style.height = "34px";
    textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      className={`previous-service-text-field${invalid ? " previous-service-required-field" : ""}`}
      value={value}
      onChange={onChange}
      aria-label={ariaLabel}
      placeholder={placeholder}
      title={title}
    />
  );
}

export default function PreviousServiceForm({
  employeeId,
  employeeName,
  onClose,
  onSubmit,
  hasExistingOriginal = false,
}) {
  const [rows, setRows] = useState([createEmptyRow()]);
  const [dropdowns, setDropdowns] = useState(null);
  const [defaultEmploymentStatusId, setDefaultEmploymentStatusId] = useState("");
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [showAllErrors, setShowAllErrors] = useState(false);

  const fieldLabelMap = {
    dateFrom: "From Date",
    dateTo: "To Date",
    designation: "Designation",
    employmentStatusId: "Status",
    salary: "Salary",
    station: "Station",
    leaveWithoutPay: "Leave w/o Pay",
    separation: "Separation",
  };

  const validationErrorList = useMemo(() => {
    const rowsById = new Map(rows.map((row, index) => [row.id, index]));
    return Object.entries(fieldErrors).map(([key, message]) => {
      const separatorIndex = key.indexOf(":");
      const rowId = Number(key.slice(0, separatorIndex));
      const field = key.slice(separatorIndex + 1);
      const rowIndex = rowsById.has(rowId) ? rowsById.get(rowId) : 0;
      return {
        key,
        rowId,
        rowIndex,
        recordNo: rowIndex + 1,
        field,
        fieldLabel: fieldLabelMap[field] || field,
        message,
      };
    });
  }, [fieldErrors, rows]);

  const groupedValidationErrors = useMemo(() => {
    const groups = new Map();
    validationErrorList.forEach((entry) => {
      if (!groups.has(entry.recordNo)) groups.set(entry.recordNo, []);
      groups.get(entry.recordNo).push(entry);
    });
    return Array.from(groups.entries());
  }, [validationErrorList]);
  const [optionsError, setOptionsError] = useState(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState("");

  const EMPTY_SEPARATION = { date: "", reason: "" };
  const [separationDetails, setSeparationDetails] = useState(EMPTY_SEPARATION);
  const [showSeparation, setShowSeparation] = useState(false);
  const [savedSeparation, setSavedSeparation] = useState(null);
  const [removingSeparation, setRemovingSeparation] = useState(false);
  const [confirmRemoveSeparation, setConfirmRemoveSeparation] = useState(false);
  // Removing saved end-of-service details requires the Application Lock
  // credentials; the passcode is held only until the DELETE request runs.
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();
  const removeSeparationPasscodeRef = useRef("");

  // Reopening the form loads any previously saved end-of-service details so
  // they can be edited. Fetch failure must not block the form itself.
  useEffect(() => {
    let cancelled = false;

    if (!employeeId) return undefined;

    getServiceRecordSeparation(employeeId)
      .then((result) => {
        const sep = result?.separation;
        if (cancelled || !sep) return;

        setSavedSeparation(sep);
        setSeparationDetails({
          date: sep.separation_date || "",
          reason: sep.separation_reason || "",
        });
        setShowSeparation(true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  /*
   * Keeps the paste listener scoped to THIS Add Service Record modal only.
   * It will not affect other pages or other forms.
   */
  const modalRef = useRef(null);
  const fieldRefs = useRef({});

  /*
   * STICKY TWO-ROW HEADER
   * The table has two stacked header rows (titles + From/To sub-headers).
   * The second row pins below the first via the --header-row-height CSS
   * variable, so both stay locked while the body scrolls. Measured from
   * the DOM (first header row height) instead of hardcoding, so the
   * offset stays correct if the header text ever wraps.
   */
  const headerRowRef = useRef(null);
  const [headerRowHeight, setHeaderRowHeight] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      setHeaderRowHeight(headerRowRef.current?.offsetHeight || 0);
    };

    measure();
    window.addEventListener("resize", measure);

    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    let cancelled = false;

    getDropdownOptions()
      .then((options) => {
        if (!cancelled) {
          const permanentStatus = (options.employmentStatuses || []).find((status) => (
            status.employment_status_name?.trim().toLowerCase() === "permanent"
          ));

          const permanentStatusId = permanentStatus?.employment_status_id || "";

          setDropdowns(options);
          setDefaultEmploymentStatusId(permanentStatusId);

          setRows((previous) => previous.map((row) => (
            row.employmentStatusId
              ? row
              : { ...row, employmentStatusId: permanentStatusId }
          )));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOptionsError(err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOptions(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const updateCell = (rowIndex, field, value) => {
    const rowId = rows[rowIndex]?.id;

    setRows((previous) => previous.map((row, index) => {
      if (index === rowIndex) return { ...row, [field]: value };

      if (field === "dateFrom" && value && index === rowIndex - 1 && !row.dateTo) {
        const dayBefore = previousDay(value);

        if (dayBefore && (!row.dateFrom || dayBefore >= row.dateFrom)) {
          return { ...row, dateTo: dayBefore };
        }
      }

      return row;
    }));

    if (rowId != null) {
      setFieldErrors((previous) => {
        const key = `${rowId}:${field}`;
        if (!(key in previous)) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      });
    }

    setError(null);
  };

  const updateOriginalFlag = (rowIndex, checked) => {
    if (checked && hasExistingOriginal) {
      setError(
        "This employee already has an Original Appointment. Edit the flagged record and move the flag there instead."
      );
      return;
    }

    setRows((previous) => previous.map((row, index) => {
      if (index === rowIndex) {
        if (checked) {
          return {
            ...row,
            isOriginalAppointment: true,
            separationBeforeOA: row.separation === "Original Appointment"
              ? row.separationBeforeOA
              : row.separation,
            separation: "Original Appointment",
          };
        }

        return {
          ...row,
          isOriginalAppointment: false,
          separation: row.separationBeforeOA || (row.separation === "Original Appointment" ? "" : row.separation),
          separationBeforeOA: "",
        };
      }

      // Clear the flag from every other record, restoring its prior
      // separation value instead of blanking it.
      return {
        ...row,
        isOriginalAppointment: false,
        separation: row.isOriginalAppointment && row.separation === "Original Appointment"
          ? (row.separationBeforeOA || "")
          : row.separation,
        separationBeforeOA: row.isOriginalAppointment ? "" : row.separationBeforeOA,
      };
    }));

    setError(null);
  };

  const addRecord = () => {
    setRows((previous) => [
      ...previous,
      createEmptyRowWithStatus(defaultEmploymentStatusId),
    ]);

    setError(null);
  };

  // ── IMPORT (paste / CSV) ──────────────────────────────────────────────
  // Spreadsheet paste behavior:
  //
  // Excel / Google Sheets
  //       ↓
  // Ctrl + C
  //       ↓
  // Ctrl + V inside this Add Service Record modal
  //       ↓
  // Every copied line becomes a new service-record row.
  //
  // Existing filled rows are preserved and the imported rows are added
  // underneath them automatically.
  const mergeImportedRows = async (importedRows) => {
    if (!importedRows?.length) return;

    setRows((previous) => {
      /*
       * Remove only the initial completely-empty placeholder row.
       * Existing records are preserved.
       */
      const base = previous.filter(
        (row) => (
          row.dateFrom ||
          row.dateTo ||
          row.designation ||
          row.salary ||
          row.station ||
          row.separation
        )
      );

      let incoming = importedRows;

      const existingHasOriginal =
        hasExistingOriginal ||
        base.some((row) => row.isOriginalAppointment);

      if (existingHasOriginal) {
        incoming = incoming.map((row) => ({
          ...row,
          isOriginalAppointment: false,
          separation: OA_REMARK_TEXT.test(row.separation?.trim() || "")
            ? ""
            : row.separation,
        }));
      }

      /*
       * IMPORTANT:
       * [...base, ...incoming] means every additional spreadsheet row
       * is automatically created underneath the previous row.
       */
      return [
        ...base,
        ...incoming.map((row) => ({
          ...row,
          id: nextServiceRecordRowId++,
          employmentStatusId:
            row.employmentStatusId || defaultEmploymentStatusId,
        })),
      ];
    });

    setError(null);
    setFieldErrors({});
  };

  const handleImportText = async (text) => {
    try {
      const currentStatusOptions = (dropdowns?.employmentStatuses || []).map((status) => ({
        value: status.employment_status_id,
        label: status.employment_status_name,
      }));

      const {
        rows: importedRows,
        unmappedStatuses,
      } = parseServiceRecordText(
        text,
        currentStatusOptions
      );

      if (unmappedStatuses.length > 0) {
        setError(
          `The following employment status(es) are not in the system: ${unmappedStatuses.join(", ")}. ` +
          "Change these rows to an existing status and import again."
        );
        return;
      }

      await mergeImportedRows(importedRows);
    } catch (err) {
      setError(
        err.message ||
        "Import failed. Check the pasted table format."
      );
    }
  };

  const handleImportTextRef = useRef(handleImportText);

  useEffect(() => {
    handleImportTextRef.current = handleImportText;
  });

  /*
   * SPREADSHEET PASTE
   *
   * The listener is attached to the modal instead of the whole document.
   * This keeps the functionality limited to Add Service Record.
   *
   * Copying multiple rows from Excel / Google Sheets and pressing Ctrl+V
   * will automatically add all rows downward.
   */
  useEffect(() => {
    const modal = modalRef.current;

    if (!modal) return;

    const handlePaste = (event) => {
      const text =
        event.clipboardData?.getData("text/plain") || "";

      if (!text.trim()) return;

      const lines = text
        .trim()
        .split(/\r?\n/)
        .filter((line) => line.trim());

      /*
       * Spreadsheet data normally contains tabs between columns.
       * CSV data is also supported.
       */
      const isSpreadsheetTable =
        text.includes("\t") ||
        (
          lines.length >= 2 &&
          lines.some((line) => line.includes(","))
        );

      if (!isSpreadsheetTable) return;

      /*
       * Stop the browser from putting the raw tab-separated text
       * into whichever input happened to have focus.
       */
      event.preventDefault();
      event.stopPropagation();

      handleImportTextRef.current(text);
    };

    modal.addEventListener("paste", handlePaste);

    return () => {
      modal.removeEventListener("paste", handlePaste);
    };
  }, []);

  const removeRecord = (rowIndex) => {
    const rowId = rows[rowIndex]?.id;

    setRows((previous) =>
      previous.filter((_, index) => index !== rowIndex)
    );

    if (rowId != null) {
      setFieldErrors((previous) => {
        const next = { ...previous };
        Object.keys(next).forEach((key) => {
          if (key.startsWith(`${rowId}:`)) delete next[key];
        });
        return next;
      });
    }

    setError(null);
  };

  const clearForm = () => {
    setRows([createEmptyRowWithStatus(defaultEmploymentStatusId)]);
    setError(null);
    setFieldErrors({});
    setShowPasteBox(false);
    setPasteText("");
  };

  const extractSalary = (input) => {
    if (input === null || input === undefined || input === "") {
      return null;
    }

    const cleanInput = String(input).replace(/,/g, "");
    const matches = cleanInput.match(/\d+(?:\.\d+)?/g);

    if (!matches) return null;

    return Number(matches[matches.length - 1]);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    // Columns left blank are legitimate: they display as "Not Specified" and
    // save as NULL. Only a row carrying no user-entered data at all (dates,
    // designation, salary, station, cause) is dropped; the status/W-O Pay
    // defaults alone do not make a row real.
    const saveableRows = rows.filter((row) =>
      row.dateFrom ||
      row.dateTo ||
      row.designation ||
      String(row.salary ?? "").trim() ||
      row.station ||
      String(row.separation ?? "").trim()
    );

    // End-of-service details are sent only when the section is open and the
    // user entered something; a collapsed/empty section never touches the
    // previously saved values.
    const separationInput = showSeparation
      ? {
          date: String(separationDetails.date ?? "").trim() || null,
          reason: String(separationDetails.reason ?? "").trim() || null,
        }
      : null;
    const hasSeparationInput = Boolean(
      separationInput &&
        (separationInput.date || separationInput.reason)
    );

    if (saveableRows.length === 0 && !hasSeparationInput) {
      setError("Please fill in at least one service record.");
      return;
    }

    const collectedErrors = [];
    const nextFieldErrors = {};

    const recordNumber = (rowIndex) => rowIndex + 1;

    rows.forEach((row, rowIndex) => {
      const rid = row.id;

      if (row.dateFrom && !isValidDateInput(row.dateFrom)) {
        const message = "Please enter a valid date.";
        nextFieldErrors[`${rid}:dateFrom`] = message;
        collectedErrors.push({
          rowId: rid,
          rowIndex,
          recordNo: recordNumber(rowIndex),
          field: "dateFrom",
          fieldLabel: "From Date",
          message,
        });
      }

      if (row.dateTo && !isValidDateInput(row.dateTo)) {
        const message = "Please enter a valid date.";
        nextFieldErrors[`${rid}:dateTo`] = message;
        collectedErrors.push({
          rowId: rid,
          rowIndex,
          recordNo: recordNumber(rowIndex),
          field: "dateTo",
          fieldLabel: "To Date",
          message,
        });
      }

      if (
        row.dateFrom &&
        row.dateTo &&
        isValidDateInput(row.dateFrom) &&
        isValidDateInput(row.dateTo) &&
        row.dateTo < row.dateFrom
      ) {
        const message = "Date To cannot be earlier than Date From.";
        nextFieldErrors[`${rid}:dateTo`] = message;
        collectedErrors.push({
          rowId: rid,
          rowIndex,
          recordNo: recordNumber(rowIndex),
          field: "dateTo",
          fieldLabel: "To Date",
          message,
        });
      }

      if (row.salary && extractSalary(row.salary) === null) {
        const message = "Please enter a valid amount.";
        nextFieldErrors[`${rid}:salary`] = message;
        collectedErrors.push({
          rowId: rid,
          rowIndex,
          recordNo: recordNumber(rowIndex),
          field: "salary",
          fieldLabel: "Salary",
          message,
        });
      }
    });

    if (separationInput?.date && !isValidDateInput(separationInput.date)) {
      const message = "Please enter a valid separation date.";
      nextFieldErrors["separation:date"] = message;
      collectedErrors.push({
        rowId: "separation",
        rowIndex: 0,
        recordNo: 0,
        field: "date",
        fieldLabel: "Separation Date",
        message,
      });
    }

    if (collectedErrors.length > 0) {
      setFieldErrors(nextFieldErrors);
      setShowAllErrors(false);
      setError(null);

      const first = collectedErrors[0];
      const ref = fieldRefs.current[`${first.rowId}:${first.field}`];
      if (ref) {
        try {
          ref.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch {
          // ignore
        }
        try {
          ref.focus();
        } catch {
          // ignore
        }
      }

      return;
    }

    setFieldErrors({});

    setSaving(true);
    setError(null);

    try {
      await onSubmit({
        records: saveableRows.map((row) => ({
          ...row,
          salary: String(row.salary ?? "").trim()
            ? extractSalary(row.salary)
            : null,
          station:
            String(row.station ?? "").trim() || null,
          employmentStatusId:
            row.employmentStatusId || null,
          dateFrom: row.dateFrom || null,
          dateTo: row.dateTo || null,
          separationCause:
            String(row.separation ?? "").trim() || null,
          isOriginalAppointment:
            Boolean(row.isOriginalAppointment),
        })),
        ...(hasSeparationInput ? { separation: separationInput } : {}),
      });

      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const statuses =
    dropdowns?.employmentStatuses || [];

  const separationAdded = Boolean(
    savedSeparation ||
      separationDetails.date ||
      separationDetails.reason
  );

  const handleRemoveSeparationConfirmed = async () => {
    const saved = savedSeparation;
    setConfirmRemoveSeparation(false);
    setSeparationDetails(EMPTY_SEPARATION);
    setShowSeparation(false);

    if (saved) {
      setRemovingSeparation(true);
      try {
        await removeServiceRecordSeparation(
          employeeId,
          removeSeparationPasscodeRef.current,
        );
        setSavedSeparation(null);
      } catch (err) {
        setSavedSeparation(saved);
        setSeparationDetails({
          date: saved.separation_date || "",
          reason: saved.separation_reason || "",
        });
        setShowSeparation(true);
        setError(err.message);
      } finally {
        removeSeparationPasscodeRef.current = "";
        setRemovingSeparation(false);
      }
    }
  };

  const designationOptions = [
    ...new Set(
      (dropdowns?.positions || [])
        .map((item) => item.position_title)
        .filter(Boolean)
    ),
  ].map((title) => ({
    value: title,
    label: title,
  }));

  const statusOptions = statuses.map((status) => ({
    value: status.employment_status_id,
    label: status.employment_status_name,
  }));

  return (
    // Fixed Light Mode: the Add form never follows a dark app theme.
    <div
      className="previous-service-overlay force-light-theme"
      role="presentation"
    >
      <div
        ref={modalRef}
        className="previous-service-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="previous-service-title"
      >
        <div className="previous-service-header">
           <div className="previous-service-header-main">
             <h2 id="previous-service-title">
               Add Service Record
             </h2>

             {employeeName ? (
               <p className="previous-service-employee-name">
                 {employeeName}
               </p>
             ) : null}
           </div>

          <button
            type="button"
            className="previous-service-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        <form
          className="previous-service-form"
          onSubmit={handleSubmit}
          autoComplete="off"
        >
          {optionsError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load form options"
              detail={optionsError}
            />
          ) : (
            <>
              {error ? (
                <p className="previous-service-error">{error}</p>
              ) : null}

               {null}
            </>
          )}

          <div className="previous-service-toolbar">
            <span>
              {rows.length} record
              {rows.length === 1 ? "" : "s"} ready to save
            </span>

            <div className="previous-service-toolbar-actions">
              <span
                className="previous-service-paste-hint"
                title="Copy a table from Excel or Google Sheets, then press Ctrl+V inside this window"
              >
                <ClipboardPaste size={14} />
                Ctrl+V to import
              </span>

              <button
                type="button"
                className="previous-service-add-row"
                onClick={addRecord}
                disabled={saving}
              >
                <Plus size={16} />
                Add Record
              </button>

              <button
                type="button"
                className="previous-service-add-separation"
                onClick={() => setShowSeparation((open) => !open)}
                disabled={saving}
                title={
                  separationAdded
                    ? "Edit the saved end-of-service details"
                    : "Add the employee's end-of-service information"
                }
              >
                {separationAdded ? (
                  <Pencil size={16} />
                ) : (
                  <Plus size={16} />
                )}
                {separationAdded ? "Edit Separation Details" : "Add Separation Details"}
              </button>
            </div>
          </div>

          {showPasteBox && (
            <div className="previous-service-pastebox">
              <textarea
                value={pasteText}
                onChange={(event) =>
                  setPasteText(event.target.value)
                }
                placeholder="Paste the copied table here (header row + record rows), then click Import."
                rows={5}
              />

              <div className="previous-service-pastebox-actions">
                <button
                  type="button"
                  className="previous-service-pastebox-import"
                  onClick={async () => {
                    if (!pasteText.trim()) {
                      setError(
                        "Paste the table text first."
                      );
                      return;
                    }

                    await handleImportText(
                      pasteText
                    );

                    setPasteText("");
                    setShowPasteBox(false);
                  }}
                >
                  Import
                </button>

                <button
                  type="button"
                  className="previous-service-pastebox-cancel"
                  onClick={() =>
                    setShowPasteBox(false)
                  }
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="previous-service-table-wrap">
            <table className="previous-service-table">
              <colgroup>
                <col className="ps-col-num" />
                <col className="ps-col-date" />
                <col className="ps-col-date" />
                <col className="ps-col-designation" />
                <col className="ps-col-status" />
                <col className="ps-col-salary" />
                <col className="ps-col-station" />
                <col className="ps-col-leave" />
                <col className="ps-col-separation" />
                <col className="ps-col-actions" />
              </colgroup>

              <thead
                style={{
                  "--header-row-height": `${headerRowHeight}px`,
                }}
              >
                <tr ref={headerRowRef}>
                  <th
                    rowSpan={2}
                    className="ps-th-number"
                  >
                    No.
                  </th>

                  <th colSpan={2}>
                    SERVICES
                    <span className="previous-service-th-subtitle">
                      (Inclusive Dates)
                    </span>
                  </th>

                  <th colSpan={3}>
                    RECORD OF APPOINTMENT
                  </th>

                  <th>
                    OFFICE ENTITY/DIVISION
                  </th>

                  <th>L/V ABS</th>

                  <th>SEPARATION</th>

                  <th
                    rowSpan={2}
                    aria-label="Actions"
                  />
                </tr>

                <tr>
                  <th>From</th>
                  <th>To</th>
                  <th>Designation</th>
                  <th>Status</th>
                  <th>Salary</th>
                  <th>
                    Station/Place of Assignment
                  </th>
                  <th>W/O Pay</th>
                  <th>Date / Cause</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <td className="previous-service-row-number">
                      {rowIndex + 1}
                    </td>

                    <td>
                      <span
                        ref={(el) => {
                          if (el) fieldRefs.current[`${row.id}:dateFrom`] = el;
                        }}
                        tabIndex={-1}
                        className="previous-service-field-anchor"
                      >
                        <DatePicker
                          type="date"
                          value={row.dateFrom}
                          onChange={(event) =>
                            updateCell(
                              rowIndex,
                              "dateFrom",
                              event.target.value
                            )
                          }
                          placeholder="Date From"
                          forceBelow
                          allowClear
                          error={fieldErrors[`${row.id}:dateFrom`]}
                          showErrorTooltip={false}
                        />
                        {fieldErrors[`${row.id}:dateFrom`] ? (
                          <span className="previous-service-inline-error">
                            {fieldErrors[`${row.id}:dateFrom`]}
                          </span>
                        ) : null}
                      </span>
                    </td>

                    <td>
                      <span
                        ref={(el) => {
                          if (el) fieldRefs.current[`${row.id}:dateTo`] = el;
                        }}
                        tabIndex={-1}
                        className="previous-service-field-anchor"
                      >
                        <DatePicker
                          type="date"
                          value={row.dateTo}
                          onChange={(event) =>
                            updateCell(
                              rowIndex,
                              "dateTo",
                              event.target.value
                            )
                          }
                          placeholder={
                            rowIndex === rows.length - 1
                              ? "Present"
                              : "Date To"
                          }
                          forceBelow
                          allowClear
                          error={fieldErrors[`${row.id}:dateTo`]}
                          showErrorTooltip={false}
                        />
                        {fieldErrors[`${row.id}:dateTo`] ? (
                          <span className="previous-service-inline-error">
                            {fieldErrors[`${row.id}:dateTo`]}
                          </span>
                        ) : null}
                      </span>
                    </td>

                    <td className="previous-service-combo-cell">
                      <span
                        ref={(el) => {
                          if (el) fieldRefs.current[`${row.id}:designation`] = el;
                        }}
                        tabIndex={-1}
                        className="previous-service-field-anchor"
                      >
                        <ServiceComboField
                          value={row.designation}
                          options={designationOptions}
                          onSelect={(value) =>
                            updateCell(
                              rowIndex,
                              "designation",
                              value
                            )
                          }
                          disabled={loadingOptions}
                          ariaLabel={`Designation for record ${rowIndex + 1}`}
                          placeholder="Not Specified"
                          allowFreeText
                          invalid={!!fieldErrors[`${row.id}:designation`]}
                          title={fieldErrors[`${row.id}:designation`]}
                        />
                        {fieldErrors[`${row.id}:designation`] ? (
                          <span className="previous-service-inline-error">
                            {fieldErrors[`${row.id}:designation`]}
                          </span>
                        ) : null}
                      </span>
                    </td>

                    <td className="previous-service-combo-cell">
                      <ServiceComboField
                        value={row.employmentStatusId}
                        options={statusOptions}
                        onSelect={(value) =>
                          updateCell(
                            rowIndex,
                            "employmentStatusId",
                            value
                          )
                        }
                        disabled={loadingOptions}
                        ariaLabel={`Status for record ${rowIndex + 1}`}
                        placeholder="Not Specified"
                      />
                    </td>

                    <td>
                      <span
                        ref={(el) => {
                          if (el) fieldRefs.current[`${row.id}:salary`] = el;
                        }}
                        tabIndex={-1}
                        className="previous-service-field-anchor"
                      >
                        <SalaryField
                          value={row.salary}
                          onChange={(event) =>
                            updateCell(
                              rowIndex,
                              "salary",
                              event.target.value
                            )
                          }
                          aria-label={`Salary for record ${rowIndex + 1}`}
                          invalid={!!fieldErrors[`${row.id}:salary`]}
                          title={fieldErrors[`${row.id}:salary`]}
                        />
                        {fieldErrors[`${row.id}:salary`] ? (
                          <span className="previous-service-inline-error">
                            {fieldErrors[`${row.id}:salary`]}
                          </span>
                        ) : null}
                      </span>
                    </td>

                    <td>
                      <ServiceTextField
                        value={row.station}
                        onChange={(event) =>
                          updateCell(
                            rowIndex,
                            "station",
                            event.target.value
                          )
                        }
                        aria-label={`Station for record ${rowIndex + 1}`}
                        placeholder="Not Specified"
                      />
                    </td>

                    <td>
                      <ServiceTextField
                        value={row.leaveWithoutPay}
                        onChange={(event) =>
                          updateCell(
                            rowIndex,
                            "leaveWithoutPay",
                            event.target.value
                          )
                        }
                        aria-label={`Leave without pay for record ${rowIndex + 1}`}
                        placeholder="Not Specified"
                      />
                    </td>

                    <td className="previous-service-separation-cell">
                      <ServiceTextField
                        value={row.separation}
                        onChange={(event) =>
                          updateCell(
                            rowIndex,
                            "separation",
                            event.target.value
                          )
                        }
                        aria-label={`Separation for record ${rowIndex + 1}`}
                        placeholder="Date / Cause"
                      />

                      {!hasExistingOriginal && (
                        <label className="previous-service-oa-flag">
                          <button
                            type="button"
                            className={`previous-service-oa-icon${
                              row.isOriginalAppointment
                                ? " previous-service-oa-icon-active"
                                : ""
                            }`}
                            onClick={() =>
                              updateOriginalFlag(
                                rowIndex,
                                !row.isOriginalAppointment
                              )
                            }
                            title="Mark as Original Appointment"
                            aria-pressed={Boolean(
                              row.isOriginalAppointment
                            )}
                            aria-label={`Original Appointment for record ${rowIndex + 1}`}
                          >
                            <Flag
                              size={13}
                              fill={
                                row.isOriginalAppointment
                                  ? "currentColor"
                                  : "none"
                              }
                            />
                          </button>

                          Original Appointment
                        </label>
                      )}
                    </td>

                    <td className="previous-service-row-actions">
                      <button
                        type="button"
                        className="previous-service-remove-row"
                        onClick={() =>
                          removeRecord(rowIndex)
                        }
                        disabled={
                          rows.length === 1 || saving
                        }
                        aria-label={`Remove record ${rowIndex + 1}`}
                        title="Remove record"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showSeparation && (
            <div className="previous-service-separation">
              <div className="previous-service-separation-header">
                <h3>End-of-Service Information</h3>

                <div className="previous-service-separation-header-actions">
                  {separationAdded && (
                    <button
                      type="button"
                      className="previous-service-separation-remove"
                      onClick={async () => {
                        // Unsaved details clear locally; only a saved record
                        // hits the server, so only that path needs identity.
                        if (savedSeparation) {
                          const passcode = await requireAuth(
                            "remove the end-of-service information",
                          );
                          if (!passcode) return;
                          removeSeparationPasscodeRef.current = passcode;
                        }
                        setConfirmRemoveSeparation(true);
                      }}
                      disabled={saving || removingSeparation}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  )}

                  <button
                    type="button"
                    className="previous-service-separation-collapse"
                    onClick={() => setShowSeparation(false)}
                    disabled={saving || removingSeparation}
                  >
                    <ChevronUp size={14} />
                    Collapse
                  </button>
                </div>
              </div>

              <div className="previous-service-separation-grid">
                <div className="previous-service-separation-field">
                  <label>Separation Date</label>
                  <DatePicker
                    value={separationDetails.date}
                    name="separationDate"
                    allowClear
                    onChange={(event) =>
                      setSeparationDetails((previous) => ({
                        ...previous,
                        date: event.target.value,
                      }))
                    }
                    error={fieldErrors["separation:date"]}
                    placeholder="MM/DD/YYYY"
                  />
                </div>

                <div className="previous-service-separation-field">
                  <label>Separation Reason</label>
                  <input
                    type="text"
                    value={separationDetails.reason}
                    onChange={(event) =>
                      setSeparationDetails((previous) => ({
                        ...previous,
                        reason: event.target.value,
                      }))
                    }
                    placeholder="e.g. Optional Retirement"
                    aria-label="Separation reason"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="previous-service-actions">
            <button
              type="button"
              className="previous-service-clear"
              onClick={clearForm}
              disabled={saving}
            >
              Clear
            </button>

            <button
              type="button"
              className="previous-service-cancel"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="previous-service-save"
              disabled={
                saving || loadingOptions
              }
            >
              {saving ? "Saving..." : "Save All"}
            </button>
          </div>
        </form>

        <ServiceRecordAuthDialog
          open={Boolean(authPrompt)}
          action={authPrompt?.action}
          onVerified={finishAuth}
          onCancel={() => finishAuth(null)}
        />

        <ConfirmDialog
          open={confirmRemoveSeparation}
          title="Remove separation details?"
          message="The end-of-service information will be permanently removed."
          confirmLabel="Remove"
          cancelLabel="Cancel"
          danger
          busy={removingSeparation}
          onConfirm={handleRemoveSeparationConfirmed}
          onCancel={() => {
            removeSeparationPasscodeRef.current = "";
            setConfirmRemoveSeparation(false);
          }}
        />
      </div>
    </div>
  );
}