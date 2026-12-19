import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, Download, FileSignature, FileSpreadsheet, FileText, X } from "lucide-react";

import SearchBar from "./SearchBar";
import { formatEmployeeName } from "../../utils/display";
import {
  filterEmployees,
  selectionSummary,
  toggleAllFiltered,
  toggleEmployee,
} from "../../utils/employeeSelection";
import { getChangedDetails } from "../../utils/exportDetails";
import {
  OVERVIEW_SECTION_KEYS,
  sectionSelectionState,
  toggleOptionSelection,
  toggleSectionSelection,
} from "../../utils/dashboardReport";
import { createSubmitLock } from "../../utils/submitLock";
import { showError, showSuccess } from "../../utils/toast";
import CheckboxCheckIcon from "./CheckboxCheckIcon";
import SelectDropdown from "./SelectDropdown";
import ServiceRecordAuthDialog from "../service-records/ServiceRecordAuthDialog";

// The row-select checkbox follows the app's own component styles.
import "../../styles/components/EmployeeCheckbox.css";

// The modal chrome (overlay, frame, preview pane, buttons) is the
// certificate modal's own CSS — both modals must look the same.
import "../../styles/components/CertificateModal.css";
import "../../styles/components/ExportPreviewModal.css";

const BIRTHDAY_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const FORMAT_META = {
  pdf: { label: "PDF", icon: FileSignature, hint: "Print-ready document" },
  csv: { label: "CSV", icon: FileText, hint: "Plain text table" },
  xlsx: { label: "XLSX", icon: FileSpreadsheet, hint: "Excel workbook" },
};

const COLUMN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// A stable empty list, so the memoised filtering does not re-run on every
// render when the export has no employee picker.
const NO_EMPLOYEES = [];

// Spreadsheet column name for a zero-based index (0 → A, 26 → AA).
const columnLetter = (index) => {
  let letter = "";
  let n = index;

  while (n >= 0) {
    letter = COLUMN_LETTERS[n % 26] + letter;
    n = Math.floor(n / 26) - 1;
  }

  return letter;
};

// The app's row checkbox with the third state the checklist needs: some of
// the section's children are picked. Clicking it selects every child, or
// clears them when they are all on — it never expands or collapses.
function SectionCheckbox({ state, onChange }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);

  return (
    <span className="employee-checkbox-wrap">
      <input
        ref={ref}
        type="checkbox"
        className="employee-checkbox"
        checked={state === "all"}
        onChange={onChange}
      />
      {state === "all" && <CheckboxCheckIcon />}
      {state === "some" && (
        <span className="checkbox-indeterminate-mark" aria-hidden="true" />
      )}
    </span>
  );
}

// CSV preview — the exported rows in a plain table, under the document
// header the CSV template carries.
export function CsvPreview({ data }) {
  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">CSV preview</p>

        {data.note && (
          <p className="export-preview-caption-inline">{data.note}</p>
        )}

        {data.letterhead?.length > 0 && (
          <div className="export-csv-letterhead">
            {data.letterhead.map((row, rowIndex) => {
              // The template keeps the letterhead in one cell — one row
              // per line. A two-column row (label, value) shows its value.
              const isEmpty = row.every((cell) => !cell);
              const isBlockTitle = row.length > 1 && row[1] === "Content";
              const value = row.length > 1 ? row[1] : row[0];

              return (
                <div
                  key={rowIndex}
                  className={`export-csv-letterhead-row${
                    isEmpty ? " empty" : ""
                  }${isBlockTitle ? " block-title" : ""}`}
                >
                  {isBlockTitle ? (
                    <span>{row[0]}</span>
                  ) : (
                    <span className="export-csv-letterhead-value">{value}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <table className="export-csv-table">
          <thead>
            <tr>
              {data.headers.map((header, index) => (
                <th key={`${header}-${index}`}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 ? (
              <tr>
                <td className="export-table-empty" colSpan={data.headers.length}>
                  No records to display.
                </td>
              </tr>
            ) : (
              data.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// XLSX preview — the workbook's cells in a spreadsheet grid: column
// letters, row numbers, a highlighted header row and one tab per sheet.
export function XlsxPreview({ data }) {
  const [sheetName, setSheetName] = useState(data.sheets[0]?.name);
  const sheet = data.sheets.find((item) => item.name === sheetName) || data.sheets[0];

  if (!sheet) return null;

  const columnCount = sheet.rows.reduce(
    (max, row) => Math.max(max, row?.length ?? 0),
    0
  );
  const startRow = sheet.startRow ?? 1;

  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">XLSX preview</p>

        {data.note && (
          <p className="export-preview-caption-inline">{data.note}</p>
        )}

        <table className="export-sheet">
          <thead>
            <tr>
              <th className="export-sheet-corner" />
              {Array.from({ length: columnCount }, (_, index) => (
                <th key={index}>{columnLetter(index)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th scope="row" className="export-sheet-row-head">
                  {startRow + rowIndex}
                </th>
                {Array.from({ length: columnCount }, (_, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={rowIndex === 0 ? "export-sheet-header-cell" : undefined}
                  >
                    {row?.[cellIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="export-sheet-tabs" role="tablist" aria-label="Worksheets">
        {data.sheets.map((item) => (
          <button
            key={item.name}
            type="button"
            role="tab"
            aria-selected={item.name === sheet.name}
            className={`export-sheet-tab${
              item.name === sheet.name ? " active" : ""
            }`}
            onClick={() => setSheetName(item.name)}
          >
            {item.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function PersonalXlsxPreview({ data }) {
  const sheet = data.sheets[0];
  if (!sheet) return null;

  const letterhead = data.visual.logos;
  const headerLines = data.visual.headerText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const { columnCount, letterheadRows } = data.visual.layout;

  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">XLSX preview</p>

        <div className="export-template-sheet">
          <div className="export-template-letterhead">
            {letterhead.map((logo, index) => (
              <img
                key={`${logo.side}-${index}`}
                className="export-template-logo"
                src={logo.src}
                alt="Letterhead logo"
                style={{
                  left: `${(logo.column / columnCount) * 100}%`,
                  top: `${(logo.row / letterheadRows) * 100}%`,
                  width: `${((logo.endColumn - logo.column) / columnCount) * 100}%`,
                  height: `${((logo.endRow - logo.row) / letterheadRows) * 100}%`,
                }}
              />
            ))}
            <div className="export-template-heading">
              {headerLines.map((line, index) => (
                <div key={`${line}-${index}`}>{line}</div>
              ))}
            </div>
          </div>

          <div className="export-template-section-title">
            {sheet.rows[0][0]}
          </div>
          <table className="export-template-table">
            <tbody>
              {sheet.rows.slice(1).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// Export preview modal: shows the file the user is about to download,
// in the format they picked.
//
// `formats`      → the formats this export supports (["pdf", "csv", "xlsx"]).
// `formatHints`  → optional { pdf, csv, xlsx } — what each format holds for
//                   this document, shown under the format's name.
// `buildPdf`       → async () => Blob — the PDF that would be written.
// `buildCsvPreview`→ async () => { headers, rows }
// `buildXlsxPreview`→ async () => { sheets: [{ name, rows, startRow }] }
// `onDownload`     → { pdf, csv, xlsx } — the download handler per format.
// `sections`       → optional { options: [{ key, label, children? }],
//                    selected: [key], onChange, note? } — the document's
//                    sections, picked in the sidebar. A section with
//                    `children` expands to its own detail options; the
//                    preview follows the selection.
export default function ExportPreviewModal({
  title,
  formats = [],
  formatHints = {},
  buildPdf,
  buildCsvPreview,
  buildXlsxPreview,
  onDownload = {},
  onClose,
  successMessage,
  errorMessage,
  // Identifies the data the preview shows. The document is rebuilt when this
  // changes — not when the page re-renders.
  previewKey = "",
  // Optional: the employees the export covers.
  //   { employees, selectedIds, onSelectedIdsChange }
  // With it, the sidebar grows an "Employees to export" picker and the right
  // panel keeps showing the PDF — the preview of what will be written —
  // whatever format is picked for the download.
  employeeSelection = null,
  // What the capped preview items are called — the record sets build one
  // "employee form" each, the Full Employee Data set one "employee profile".
  previewNoun = "employee forms",
  // With a picker the user is choosing people, so the PDF stays on screen
  // whatever format is picked. A multi-employee form export sets this to
  // false: the format button decides what the preview shows.
  alwaysShowPdf = null,
  sections = null,
  birthdayMonth = null,
  onBirthdayMonthChange = null,
  // Optional: the Leave Record year selector ("all" or "YYYY").
  leaveYear = "all",
  onLeaveYearChange = null,
  leaveYearOptions = [],
  // The single Organizational Overview unit selector: ALL or a unit code.
  orgLevelUnit = "ALL",
  onOrgLevelUnitChange = null,
  orgUnitOptions = [],
  // Optional: the document's content, editable in the sidebar.
  //   { fields: [{ key, label, group? }], values: { key: value }, onChange }
  // Draft edits are applied together after one HRIS Security Passcode check.
  details = null,
}) {
  const [format, setFormat] = useState(formats[0] || "pdf");
  const [pdfUrl, setPdfUrl] = useState("");
  const [csvData, setCsvData] = useState(null);
  const [xlsxData, setXlsxData] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [previewEmpty, setPreviewEmpty] = useState(false);
  // How much of a multi-employee document has been built so far:
  // { done, total, stage } while it builds, null otherwise.
  const [previewProgress, setPreviewProgress] = useState(null);
  // Why the preview holds fewer forms than the download will, and how many
  // it holds out of how many.
  const [previewNote, setPreviewNote] = useState("");
  const [previewShown, setPreviewShown] = useState(0);
  const [previewTotal, setPreviewTotal] = useState(0);
  // Record-set previews stop at the builder's own form limit. This asks for
  // every form instead — slower and a much bigger file, so it is opt-in.
  const [previewAll, setPreviewAll] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  // Synchronous one-shot lock: a second click in the same tick cannot start
  // a second download (and therefore a second audit record).
  const downloadLock = useRef(createSubmitLock()).current;
  const [employeeSearch, setEmployeeSearch] = useState("");
  // Which checklist groups are open. Expansion is UI state only — folding a
  // group away never changes what the export includes.
  const [openSections, setOpenSections] = useState({});

  // The content as it is edited in the sidebar, and the batch waiting for
  // the HRIS Security Passcode that confirms it.
  const detailsValues = details?.values;

  const [draft, setDraft] = useState(detailsValues || {});
  const [pendingChange, setPendingChange] = useState(null);

  // The committed values changed (the parent accepted an edit, or a
  // different document was opened): the draft follows them.
  const [lastDetailsValues, setLastDetailsValues] = useState(detailsValues);
  if (detailsValues !== lastDetailsValues) {
    setLastDetailsValues(detailsValues);
    setDraft(detailsValues || {});
  }

  const changedDetails = getChangedDetails(details?.fields, detailsValues, draft);

  // The employees the export covers, and the ones the user picked.
  const employees = employeeSelection?.employees || NO_EMPLOYEES;
  const selectedIds = employeeSelection?.selectedIds || [];
  // Nothing ticked: there is no document to build, so the pane says so
  // instead of showing the builder's "no data" error.
  const emptySelection = Boolean(employeeSelection) && selectedIds.length === 0;
  const paneStatus = emptySelection
    ? "Select at least one employee to preview this export."
    : "Generating preview...";
  const keepPdfOnScreen = alwaysShowPdf ?? Boolean(employeeSelection);

  const filteredEmployees = useMemo(
    () => filterEmployees(employees, employeeSearch),
    [employees, employeeSearch],
  );

  const filteredIds = useMemo(
    () => filteredEmployees.map((employee) => employee.employee_id),
    [filteredEmployees],
  );

  // Some exports (Leave Record for a specific year) can only include some of
  // the roster. The restricted ids stay in the list but cannot be ticked, and
  // Select All only picks the allowed ones.
  const eligibleIds = employeeSelection?.eligibleIds;
  const eligibleIdSet = useMemo(
    () => (Array.isArray(eligibleIds) ? new Set(eligibleIds) : null),
    [eligibleIds],
  );
  const isEligible = (employeeId) => !eligibleIdSet || eligibleIdSet.has(employeeId);

  const filteredEligibleIds = useMemo(
    () => filteredIds.filter((id) => !eligibleIdSet || eligibleIdSet.has(id)),
    [filteredIds, eligibleIdSet],
  );

  const selectedInFilter = filteredEligibleIds.filter((id) =>
    selectedIds.includes(id),
  );
  const allFilteredSelected =
    filteredEligibleIds.length > 0 &&
    selectedInFilter.length === filteredEligibleIds.length;
  const someFilteredSelected =
    selectedInFilter.length > 0 && !allFilteredSelected;

  const summary = selectionSummary(selectedIds, employees);

  // The document's sections and the ones the user kept. The selection lives
  // in the parent, so a rebuilt preview (a zoom, a refresh) never resets it.
  const sectionOptions = sections?.options || [];
  const selectedSections = sections?.selected || [];
  const allSectionsSelected = OVERVIEW_SECTION_KEYS.every((key) =>
    selectedSections.includes(key),
  );

  const setSections = (next) => sections?.onChange?.(next);

  const toggleOpen = (key) =>
    setOpenSections((current) => ({ ...current, [key]: !current[key] }));

  // The "Select all" box shows a third state when only some of the current
  // search results are picked.
  const selectAllRef = useRef(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const handleToggleEmployee = (employeeId) => {
    if (!isEligible(employeeId)) return;
    employeeSelection?.onSelectedIdsChange?.(
      toggleEmployee(selectedIds, employeeId),
    );
  };

  const handleToggleAll = () => {
    employeeSelection?.onSelectedIdsChange?.(
      toggleAllFiltered(selectedIds, filteredEligibleIds, !allFilteredSelected),
    );
  };

  // Clear drops every pick, including employees hidden by the search — the
  // count in the header is the whole selection, so this is what "0 selected"
  // means. The download stays disabled until at least one is ticked again.
  const handleClearSelection = () => {
    employeeSelection?.onSelectedIdsChange?.([]);
  };

  // ── Editing the document's content ─────────────────────────────────────
  const handleEdit = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const handleSaveChanges = () => {
    if (changedDetails.length === 0) return;
    setPendingChange(changedDetails);
  };

  // ServiceRecordAuthDialog verifies with the same Security Passcode / PIN
  // mechanism as the Unlock HRIS screen before these edits are applied.
  const handleConfirmedChange = () => {
    if (!pendingChange || !details) return;
    details.onChange(draft);
    setPendingChange(null);
  };

  const handleCancelChange = () => setPendingChange(null);

  // Newest preview Blob's URL, revoked when replaced or on close.
  const urlRef = useRef("");

  // The builders are recreated whenever the page re-renders — the list is
  // refetched every 30 seconds and the records come back as new objects even
  // when nothing changed. The preview follows the DATA (previewKey), not the
  // builder identity, so a background refresh never rebuilds or reloads the
  // document.
  const buildPdfRef = useRef(buildPdf);
  const buildCsvRef = useRef(buildCsvPreview);
  const buildXlsxRef = useRef(buildXlsxPreview);

  useEffect(() => {
    buildPdfRef.current = buildPdf;
    buildCsvRef.current = buildCsvPreview;
    buildXlsxRef.current = buildXlsxPreview;
  }, [buildPdf, buildCsvPreview, buildXlsxPreview]);

  // A different document (another selection, another employee) starts short
  // again; asking for all forms applies only to the preview that is open.
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- a new document resets the preview scope */
    setPreviewAll(false);
  }, [previewKey]);

  // Live preview: the picked format decides what is built and shown.
  useEffect(() => {
    let cancelled = false;

    /* eslint-disable react-hooks/set-state-in-effect -- clear the previous format's state when the user switches format */
    setPreviewError("");
    setPreviewEmpty(false);
    setPreviewNote("");
    setPreviewProgress(null);
    setPreviewShown(0);
    setPreviewTotal(0);
    /* eslint-enable react-hooks/set-state-in-effect */

    (async () => {
      try {
        // Nothing ticked: drop the previous document instead of asking a
        // builder for an empty one (which would surface as a load error).
        if (emptySelection) {
          if (urlRef.current) {
            URL.revokeObjectURL(urlRef.current);
            urlRef.current = null;
          }
          setPdfUrl("");
          setCsvData(null);
          setXlsxData(null);
          return;
        }

        if (format === "pdf" || keepPdfOnScreen) {
          // A document built form by form (one per employee) reports its
          // progress, so a long export shows what it is doing instead of a
          // still screen. Builders that return a plain Blob simply ignore it.
          const result = await buildPdfRef.current(
            (done, total, stage) => {
              if (!cancelled && total > 1) {
                setPreviewProgress({ done, total, stage: stage || "building" });
              }
            },
            { previewAll },
          );

          if (result?.empty) {
            if (cancelled) return;
            if (urlRef.current) {
              URL.revokeObjectURL(urlRef.current);
              urlRef.current = null;
            }
            setPdfUrl("");
            setPreviewNote(result.note || "");
            setPreviewShown(0);
            setPreviewTotal(0);
            setPreviewProgress(null);
            setPreviewEmpty(true);
            setPreviewError(result.message || "No data to preview.");
            return;
          }

          const blob = result instanceof Blob ? result : result?.blob;
          const note = result instanceof Blob ? "" : result?.note || "";
          const shown = result instanceof Blob ? 0 : result?.shown || 0;
          const total = result instanceof Blob ? 0 : result?.total || 0;

          if (!blob) {
            throw new Error("No preview data");
          }

          const url = URL.createObjectURL(blob);

          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }

          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;

          setPdfUrl(url);
          setPreviewNote(note);
          setPreviewShown(shown);
          setPreviewTotal(total);
          setPreviewProgress(null);
        } else if (format === "csv") {
          const data = await buildCsvRef.current();
          if (cancelled) return;
          if (data?.empty) {
            setCsvData(null);
            setPreviewEmpty(true);
            setPreviewError(data.message || "No data to preview.");
            return;
          }
          setCsvData(data);
        } else {
          const data = await buildXlsxRef.current();
          if (cancelled) return;
          if (data?.empty) {
            setXlsxData(null);
            setPreviewEmpty(true);
            setPreviewError(data.message || "No data to preview.");
            return;
          }
          setXlsxData(data);
        }
      } catch (error) {
        console.error("Export preview failed:", error);
        if (!cancelled) {
          setPreviewProgress(null);
          setPreviewError("Could not load the export preview.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // The committed details are part of the document: when they change, the
    // preview is rebuilt with them.
  }, [format, previewKey, keepPdfOnScreen, detailsValues, previewAll, emptySelection]);

  // Revoke the last preview when the modal unmounts.
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const handleDownload = async () => {
    const handler = onDownload[format];

    if (!handler || !downloadLock.start()) return;

    setIsDownloading(true);

    try {
      const result = await handler();
      if (result == null || result === false) return;
      showSuccess(successMessage || `${exportSubject} exported successfully.`, { key: "export" });
      onClose();
    } catch (error) {
      console.error("Export failed:", error);
      showError(errorMessage || `Could not export ${exportSubject}. Please try again.`, { key: "export" });
    } finally {
      setIsDownloading(false);
      downloadLock.finish();
    }
  };

  const current = FORMAT_META[format] || FORMAT_META.pdf;
  const exportSubject = String(title || "Selected data").replace(/^Export\s+/i, "").trim();

  return (
    // Fixed Light Mode: the export dialog never follows a dark app theme.
    <div className="coe-overlay force-light-theme">
      <div className="coe-modal export-preview-modal">
        {/* HEADER */}

        <div className="coe-header">
          <div className="coe-header-content">
            <h2>
              <Download size={18} />
              {title}
            </h2>
          </div>

          <button
            type="button"
            className="coe-close-button"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}

        <div className="coe-body">
          {/* FORMAT PICKER — every field stays as it is in the record; only
              the file format is chosen here. */}

          <div className="coe-form-pane export-format-pane">
            <span className="coe-form-section-title">Export Format</span>

            {formats.map((key) => {
              const meta = FORMAT_META[key];
              const Icon = meta.icon;
              const hint = formatHints[key] || meta.hint;

              return (
                <button
                  key={key}
                  type="button"
                  className={`export-format-option${
                    format === key ? " active" : ""
                  }`}
                  aria-pressed={format === key}
                  onClick={() => setFormat(key)}
                >
                  <Icon size={16} />
                  <span className="export-format-label">{meta.label}</span>
                  <span className="export-format-hint">{hint}</span>
                </button>
              );
            })}

            <p className="export-preview-note">
              Preview uses the same data and template as the downloaded file.
            </p>

            {/* LEAVE YEAR PICKER — all years, or one specific year. The
                preview follows the choice and the download uses the same
                year. */}

            {onLeaveYearChange && (
              <div className="export-sections-panel export-year-panel">
                <span className="coe-form-section-title">Leave Year</span>
                <SelectDropdown
                  label="Leave year to export"
                  value={leaveYear ?? "all"}
                  options={[
                    { value: "all", label: "All years" },
                    ...leaveYearOptions.map((year) => ({
                      value: String(year),
                      label: String(year),
                    })),
                  ]}
                  onChange={(optionValue) => {
                    onLeaveYearChange(optionValue === "all" ? "all" : String(optionValue));
                  }}
                  id="leave-export-year"
                  fixedPanel
                  triggerClassName="export-birthday-month__trigger"
                  panelClassName="export-menu-panel coe-select-panel export-menu-panel--birthday"
                />
                <p className="export-preview-note">
                  Pick All years for the full history, or one year to export only that year's rows. Earlier years still count toward the opening balance.
                </p>
              </div>
            )}

            {/* SECTION PICKER — which of the document's sections the file
                carries. It sits directly under the export option and its
                note, in the same sidebar. A group expands to its own detail
                options; deselecting anything rebuilds the preview without
                it, and the layout closes up around the rest. */}

            {sections && (
              <div className="export-sections-panel">
                <div className="export-sections-head">
                  <span className="coe-form-section-title">
                    Select Data to Include
                  </span>

                  <div className="export-sections-actions">
                    <button
                      type="button"
                      className="export-sections-action"
                      onClick={() => setSections(OVERVIEW_SECTION_KEYS)}
                      disabled={allSectionsSelected}
                    >
                      Select All
                    </button>

                    <span className="export-sections-divider" aria-hidden="true">
                      |
                    </span>

                    <button
                      type="button"
                      className="export-sections-action"
                      onClick={() => setSections([])}
                      disabled={selectedSections.length === 0}
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="export-sections-list">
                  {sectionOptions.map((section) => {
                    const state = sectionSelectionState(
                      section,
                      selectedSections,
                    );
                    const expanded = Boolean(openSections[section.key]);
                    const hasChildren = Boolean(section.children?.length);
                    const hasBirthdayMonth =
                      section.key === "birthdays" &&
                      Boolean(onBirthdayMonthChange);
                    const hasOrgUnitPicker =
                      section.key === "organizational" &&
                      Boolean(onOrgLevelUnitChange) &&
                      orgUnitOptions.length > 0;
                    const hasExpandableContent =
                      hasChildren || hasBirthdayMonth || hasOrgUnitPicker;

                    return (
                      <div key={section.key} className="export-section">
                        <div
                          className={`export-section-row${
                            state !== "none" ? " selected" : ""
                          }`}
                        >
                          <label className="export-section-main">
                            <SectionCheckbox
                              state={state}
                              onChange={() =>
                                setSections(
                                  toggleSectionSelection(
                                    section,
                                    selectedSections,
                                  ),
                                )
                              }
                            />
                            <span className="export-section-label">
                              {section.label}
                            </span>
                          </label>

                          {hasExpandableContent && (
                            <button
                              type="button"
                              className="export-section-disclosure"
                              aria-expanded={expanded}
                              aria-label={`${expanded ? "Collapse" : "Expand"} ${section.label}`}
                              onClick={() => toggleOpen(section.key)}
                            >
                              {expanded ? (
                                <ChevronDown size={14} />
                              ) : (
                                <ChevronRight size={14} />
                              )}
                            </button>
                          )}
                        </div>

                        {hasExpandableContent && expanded && (
                          <div className="export-section-children">
                            {hasChildren &&
                              section.children.map((child) => {
                                const checked = selectedSections.includes(
                                  child.key,
                                );

                                return (
                                  <label
                                    key={child.key}
                                    className={`export-section-row export-section-child${
                                      checked ? " selected" : ""
                                    }`}
                                  >
                                    <SectionCheckbox
                                      state={checked ? "all" : "none"}
                                      onChange={() =>
                                        setSections(
                                          toggleOptionSelection(
                                            child.key,
                                            selectedSections,
                                          ),
                                        )
                                      }
                                    />
                                    <span className="export-section-label">
                                      {child.label}
                                    </span>
                                  </label>
                                );
                              })}
                            {section.key === "organizational" &&
                              onOrgLevelUnitChange &&
                              orgUnitOptions.length > 0 && (
                                <SelectDropdown
                                  key="org-level-unit"
                                  label="Position-level breakdown unit"
                                  value={orgLevelUnit}
                                  options={orgUnitOptions}
                                  onChange={onOrgLevelUnitChange}
                                  id="export-org-level-unit"
                                  fixedPanel
                                  triggerClassName="export-birthday-month__trigger"
                                  panelClassName="export-menu-panel coe-select-panel export-menu-panel--birthday"
                                />
                              )}
                            {hasBirthdayMonth && (
                              <SelectDropdown
                                key="birthday-month"
                                label="Birthday month"
                                value={birthdayMonth ?? new Date().getMonth()}
                                options={[
                                  { value: "all", label: "All" },
                                  ...Array.from({ length: 12 }, (_, month) => ({
                                    value: month,
                                    label: BIRTHDAY_MONTH_NAMES[month],
                                  })),
                                ]}
                                onChange={(optionValue) => {
                                  onBirthdayMonthChange(
                                    optionValue === "all" ? "all" : Number(optionValue),
                                  );
                                }}
                                id="birthday-month"
                                fixedPanel
                                triggerClassName="export-birthday-month__trigger"
                                panelClassName="export-menu-panel coe-select-panel export-menu-panel--birthday"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {sections?.note && (
                  <p className="export-sections-status">{sections.note}</p>
                )}

                {selectedSections.length === 0 && (
                  <p className="export-sections-note" role="alert">
                    Select at least one section to include in the export.
                  </p>
                )}
              </div>
            )}

            {/* DOCUMENT PREVIEW — edit fields here, then save all changes
                together after one HRIS Security Passcode confirmation. */}

            {details && (
              <div className="export-details-panel">
                <span className="coe-form-section-title">Document Preview</span>

                {details.fields.map((field, index) => (
                  <div key={field.key}>
                    {field.group &&
                      (index === 0 ||
                        details.fields[index - 1].group !== field.group) && (
                        <span className="export-details-group">{field.group}</span>
                      )}

                    <div className="coe-field">
                      {field.type === "date" ? (
                        <>
                          <label htmlFor={`export-detail-${field.key}`}>
                            {field.label}
                          </label>
                          <div className="coe-date-wrap">
                            <input
                              id={`export-detail-${field.key}`}
                              type="date"
                              value={draft[field.key] ?? ""}
                              onChange={(event) =>
                                handleEdit(field.key, event.target.value)
                              }
                            />
                            <CalendarDays size={16} className="coe-date-icon" />
                          </div>
                        </>
                      ) : (
                        <>
                          <label htmlFor={`export-detail-${field.key}`}>
                            {field.label}
                          </label>
                          <input
                            id={`export-detail-${field.key}`}
                            type="text"
                            value={draft[field.key] ?? ""}
                            onChange={(event) => handleEdit(field.key, event.target.value)}
                          />
                        </>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="coe-btn coe-btn-primary export-details-save"
                  onClick={handleSaveChanges}
                  disabled={changedDetails.length === 0}
                >
                  Save Changes
                </button>

                <p className="export-details-note">
                  Save your edits together, then confirm once with your HRIS Security Passcode.
                </p>
              </div>
            )}

            {/* EMPLOYEE PICKER — who the export covers. It sits under the
                format buttons, in the same sidebar. The search only changes
                what is listed; the selection is kept. */}

            {employeeSelection && (
              <div className="export-employee-panel">
                <div className="export-employee-panel-head">
                  <span className="coe-form-section-title">Employees to Export</span>
                  <span className="export-employee-count">{summary.label}</span>
                </div>

                <SearchBar
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                  placeholder="Search employees by name or item no..."
                  ariaLabel="Search employees by name or item number"
                />

                <div className="export-employee-actions">
                  <label className="export-employee-selectall">
                    <span className="employee-checkbox-wrap">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        className="employee-checkbox"
                        checked={allFilteredSelected}
                        disabled={filteredEligibleIds.length === 0}
                        onChange={handleToggleAll}
                      />
                      {someFilteredSelected ? (
                        <span className="checkbox-indeterminate-mark" aria-hidden="true" />
                      ) : (
                        allFilteredSelected && <CheckboxCheckIcon />
                      )}
                    </span>
                    <span>Select All</span>
                  </label>

                  <button
                    type="button"
                    className="export-employee-clear"
                    onClick={handleClearSelection}
                    disabled={selectedIds.length === 0}
                    aria-label="Clear employee selection"
                  >
                    Clear
                  </button>
                </div>

                {employeeSelection.restrictionNote && (
                  <p className="export-employee-note">
                    {employeeSelection.restrictionNote}
                  </p>
                )}

                <div className="export-employee-list">
                  {filteredEmployees.map((employee) => {
                    const isSelected = selectedIds.includes(employee.employee_id);
                    const eligible = isEligible(employee.employee_id);

                    return (
                      <label
                        key={employee.employee_id}
                        className={`export-employee-row${
                          isSelected ? " selected" : ""
                        }${eligible ? "" : " disabled"}`}
                        title={
                          eligible
                            ? undefined
                            : employeeSelection.ineligibleHint ||
                              "Not available for this export"
                        }
                      >
                        <span className="employee-checkbox-wrap">
                          <input
                            type="checkbox"
                            className="employee-checkbox"
                            checked={isSelected}
                            disabled={!eligible}
                            onChange={() => handleToggleEmployee(employee.employee_id)}
                          />
                          {isSelected && <CheckboxCheckIcon />}
                        </span>
                        <span className="export-employee-row-text">
                          <span className="export-employee-name">
                            {employee.full_name || formatEmployeeName(employee)}
                          </span>
                          <span className="export-employee-id">
                            {employee.plantilla_item_no || "—"}
                          </span>
                        </span>
                      </label>
                    );
                  })}

                  {filteredEmployees.length === 0 && (
                    <p className="export-employee-empty">
                      No employees match “{employeeSearch}”.
                    </p>
                  )}
                </div>

                {summary.selected === 0 && (
                  <p className="export-employee-note">
                    Select at least one employee to continue.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* PREVIEW — one view per format */}

          {format === "pdf" || keepPdfOnScreen ? (
            <div
              className={`coe-preview-pane${
                pdfUrl || previewProgress || previewNote
                  ? " export-preview-pane--fill"
                  : ""
              }`}
            >
              {(previewProgress ||
                previewNote ||
                (previewAll && previewTotal > 0)) && (
                <p className="export-preview-caption" role="status">
                  <span>
                    {previewProgress
                      ? previewProgress.stage === "loading"
                        ? `Loading employee records… ${previewProgress.done} of ${previewProgress.total}`
                        : `Generating preview… ${previewProgress.done} of ${previewProgress.total} ${previewNoun}`
                      : previewAll
                        ? `Showing all ${previewShown} ${previewNoun}. Downloading will include all ${previewTotal}.`
                        : previewNote}
                  </span>
                  {(previewAll || previewNote) &&
                    previewShown > 0 &&
                    previewTotal > 1 && (
                      <button
                        type="button"
                        className="export-preview-caption-action"
                        onClick={() => setPreviewAll((all) => !all)}
                      >
                        {previewAll
                          ? "Preview fewer forms"
                          : `Preview all ${previewTotal}`}
                      </button>
                    )}
                </p>
              )}

              {pdfUrl ? (
                <iframe
                  key={pdfUrl}
                  className="coe-preview-frame"
                  title="Export PDF preview"
                  src={pdfUrl}
                />
              ) : (
                <p className="coe-preview-status">
                  {previewError || paneStatus}
                </p>
              )}
            </div>
          ) : format === "csv" ? (
            csvData ? (
              <CsvPreview data={csvData} />
            ) : (
              <div className="coe-preview-pane">
                <p className="coe-preview-status">
                  {previewError || paneStatus}
                </p>
              </div>
            )
          ) : xlsxData ? (
            xlsxData.visual ? (
              <PersonalXlsxPreview data={xlsxData} />
            ) : (
              <XlsxPreview data={xlsxData} />
            )
          ) : (
            <div className="coe-preview-pane">
              <p className="coe-preview-status">
                {previewError || paneStatus}
              </p>
            </div>
          )}
        </div>

        {/* FOOTER */}

        <div className="coe-footer">
          <button
            type="button"
            className="coe-btn coe-btn-ghost"
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="button"
            className="coe-btn coe-btn-primary"
            onClick={handleDownload}
            disabled={
              isDownloading ||
              previewEmpty ||
              (employeeSelection && summary.selected === 0) ||
              (sections && selectedSections.length === 0)
            }
          >
            {isDownloading
              ? "Preparing..."
              : `Download ${current.label}`}
          </button>
        </div>

        {/* CONFIRMATION — one HRIS Security Passcode check for the whole batch. */}
        <ServiceRecordAuthDialog
          open={Boolean(pendingChange)}
          action={`save ${pendingChange?.length ?? 0} field${
            pendingChange?.length === 1 ? "" : "s"
          }`}
          onVerified={handleConfirmedChange}
          onCancel={handleCancelChange}
        />
      </div>
    </div>
  );
}
