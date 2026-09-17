import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ClipboardPaste, FileUp, Flag, Plus, Trash2, X } from "lucide-react";

import { getDropdownOptions } from "../api/employeeApi";
import { bulkCreateLookup } from "../api/lookupApi";
import { parseServiceRecordText } from "../utils/serviceRecordImport";
import DatePicker from "./DatePicker";
import ServiceComboField from "./ServiceComboField";
import "../styles/components/AddServiceRecordForm.css";

const createEmptyRow = () => ({
  dateFrom: "",
  dateTo: "",
  designation: "",
  employmentStatusId: "",
  salary: "",
  station: "",
  leaveWithoutPay: "None",
  separation: "",
  isOriginalAppointment: false,
});


const createEmptyRowWithStatus = (employmentStatusId = "") => ({
  ...createEmptyRow(),
  employmentStatusId,
});

// Matches the annotation the flag auto-fills into the remarks box.
const OA_REMARK_TEXT = /^original\s+appointment$/i;

function ServiceTextField({ value, onChange, ariaLabel, placeholder, invalid }) {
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
    />
  );
}

export default function PreviousServiceForm({ onClose, onSubmit, hasExistingOriginal = false }) {
  const [rows, setRows] = useState([createEmptyRow()]);
  const [dropdowns, setDropdowns] = useState(null);
  const [defaultEmploymentStatusId, setDefaultEmploymentStatusId] = useState("");
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState("");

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
            row.employmentStatusId ? row : { ...row, employmentStatusId: permanentStatusId }
          )));
        }
      })
      .catch((err) => {
        if (!cancelled) setError(`Failed to load form options: ${err.message}`);
      })
      .finally(() => {
        if (!cancelled) setLoadingOptions(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const updateCell = (rowIndex, field, value) => {
    setRows((previous) => previous.map((row, index) => (
      index === rowIndex ? { ...row, [field]: value } : row
    )));
    setError(null);
  };

  // Original Appointment is unique: flagging one row unflags the others.
  // Blocked entirely when the employee already has an Original Appointment —
  // moving it is an edit-table action, not an add-records action.
  // The Date/Cause column doubles as the remarks box, so flagging a record
  // fills it with the "Original Appointment" annotation (and clears it again
  // on unflag when it still holds just that annotation).
  const updateOriginalFlag = (rowIndex, checked) => {
    if (checked && hasExistingOriginal) {
      setError("This employee already has an Original Appointment. Edit the flagged record and move the flag there instead.");
      return;
    }
    setRows((previous) => previous.map((row, index) => {
      const base = { ...row, isOriginalAppointment: index === rowIndex ? checked : false };
      if (index !== rowIndex) return base;
      if (checked) return { ...base, separation: "Original Appointment" };
      return {
        ...base,
        separation: row.separation === "Original Appointment" ? "" : row.separation,
      };
    }));
    setError(null);
  };

  const addRecord = () => {
    setRows((previous) => [...previous, createEmptyRowWithStatus(defaultEmploymentStatusId)]);
    setError(null);
  };

  // ── IMPORT (paste / CSV) ──────────────────────────────────────────────
  // Parses tabular text into rows and merges them into the grid. Unknown
  // statuses are auto-created via the bulk lookup endpoint, then mapped.
  const mergeImportedRows = async (importedRows) => {
    setRows((previous) => {
      const base = previous.filter(
        (row) => row.dateFrom || row.dateTo || row.designation || row.salary || row.station || row.separation
      );
      let incoming = importedRows;

      // Respect the existing-Original rule: only honor an imported OA flag
      // when the employee has none yet; otherwise strip flags and remarks
      // that merely repeat the annotation.
      const existingHasOriginal = hasExistingOriginal || base.some((row) => row.isOriginalAppointment);
      if (existingHasOriginal) {
        incoming = incoming.map((row) => ({
          ...row,
          isOriginalAppointment: false,
          separation: OA_REMARK_TEXT.test(row.separation?.trim() || "") ? "" : row.separation,
        }));
      }

      return [...base, ...incoming.map((row) => ({
        ...row,
        employmentStatusId: row.employmentStatusId || defaultEmploymentStatusId,
      }))];
    });
    setError(null);
  };

  const handleImportText = async (text) => {
    try {
      // Compute from state directly (not the render-scope `statusOptions`,
      // which is declared later and can be stale in the paste listener).
      const currentStatusOptions = (dropdowns?.employmentStatuses || []).map((status) => ({
        value: status.employment_status_id,
        label: status.employment_status_name,
      }));
      const { rows: importedRows, unmappedStatuses } = parseServiceRecordText(text, currentStatusOptions);

      if (unmappedStatuses.length > 0) {
        // Auto-create the missing statuses, then map imported rows to ids.
        const { entries } = await bulkCreateLookup("employmentStatuses", unmappedStatuses);
        const createdMap = new Map(entries.map((entry) => [entry.name.trim().toLowerCase(), entry.id]));
        setDropdowns((previous) => ({
          ...previous,
          employmentStatuses: [
            ...(previous?.employmentStatuses || []),
            ...unmappedStatuses.map((name) => ({
              employment_status_id: createdMap.get(name.toLowerCase()),
              employment_status_name: name,
            })),
          ],
        }));
        importedRows.forEach((row) => {
          if (row._unmappedStatus && row._rawStatus) {
            row.employmentStatusId = createdMap.get(String(row._rawStatus).trim().toLowerCase()) || "";
            row._unmappedStatus = false;
          }
        });
      }

      await mergeImportedRows(importedRows);
    } catch (err) {
      setError(err.message || "Import failed. Check the pasted table format.");
    }
  };

  // Paste-listening: while the modal is open, Ctrl+V anywhere in it imports
  // tabular data directly. This avoids navigator.clipboard.readText(), which
  // browsers often block for document focus/permission reasons.
  // A ref keeps the listener stable while always calling the latest handler
  // (avoids stale `dropdowns` from the first render).
  const handleImportTextRef = useRef(handleImportText);
  useEffect(() => {
    handleImportTextRef.current = handleImportText;
  });

  useEffect(() => {
    const handlePaste = (event) => {
      const text = event.clipboardData?.getData("text/plain") || "";
      // Only intercept real table data (tabs or multi-line CSV), not plain
      // text a user might be pasting into a form field.
      const isTable = text.includes("\t") || (text.trim().split(/\r?\n/).length >= 2 && text.includes(","));
      if (!text.trim() || !isTable) return;
      event.preventDefault();
      handleImportTextRef.current(text);
    };

    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, []);

  const handleFileImport = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleImportText(String(reader.result || ""));
    reader.onerror = () => setError("Could not read that file.");
    reader.readAsText(file);
    event.target.value = "";
  };

  const removeRecord = (rowIndex) => {
    setRows((previous) => previous.filter((_, index) => index !== rowIndex));
    setError(null);
  };

  const extractSalary = (input) => {
    if (input === null || input === undefined || input === "") return null;
    const cleanInput = String(input).replace(/,/g, '');
    const matches = cleanInput.match(/\d+(?:\.\d+)?/g);
    if (!matches) return null;
    return Number(matches[matches.length - 1]);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setShowRequiredErrors(true);
    // From/To dates stay optional: old service records sometimes omit them.
    const requiredFields = [
      "designation",
      "employmentStatusId",
      "salary",
      "station",
      "leaveWithoutPay",
      "separation",
    ];
    if (rows.some((row) => requiredFields.some((field) => !String(row[field] ?? "").trim()))) {
      setError("Please complete all required fields. From/To dates may be left blank for old records.");
      return;
    }
    if (rows.some((row) => row.dateFrom && row.dateTo && row.dateTo < row.dateFrom)) {
      setError("Date To cannot be earlier than Date From.");
      return;
    }

    // Validate salary
    for (const row of rows) {
      if (row.salary && extractSalary(row.salary) === null) {
        setError(`Invalid salary value: "${row.salary}"`);
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        records: rows.map((row) => ({
          ...row,
          // Grid values may arrive as strings or numbers (imported rows keep
          // salaries as text, but stay defensive) — always normalize.
          salary: String(row.salary ?? "").trim() ? extractSalary(row.salary) : null,
          placeOfAssignment: String(row.station ?? "").trim() || null,
          employmentStatusId: row.employmentStatusId || null,
          dateFrom: row.dateFrom || null,
          dateTo: row.dateTo || null,
          separationCause: String(row.separation ?? "").trim() || null,
          isOriginalAppointment: Boolean(row.isOriginalAppointment),
        })),
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const statuses = dropdowns?.employmentStatuses || [];
  const designationOptions = [...new Set(
    (dropdowns?.positions || [])
      .map((item) => item.position_title)
      .filter(Boolean),
  )].map((title) => ({ value: title, label: title }));
  const statusOptions = statuses.map((status) => ({
    value: status.employment_status_id,
    label: status.employment_status_name,
  }));

  return (
    <div className="previous-service-overlay" role="presentation">
      <div className="previous-service-modal" role="dialog" aria-modal="true" aria-labelledby="previous-service-title">
        <div className="previous-service-header">
          <div>
            <h2 id="previous-service-title">Add Service Record</h2>
            <p>Enter the employee&apos;s existing historical service records.</p>
          </div>
          <button type="button" className="previous-service-close" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>

        <form className="previous-service-form" onSubmit={handleSubmit}>
          {error && <p className="previous-service-error">{error}</p>}

          <div className="previous-service-toolbar">
            <span>{rows.length} record{rows.length === 1 ? "" : "s"} ready to save</span>
            <div className="previous-service-toolbar-actions">
              <span className="previous-service-paste-hint" title="Copy the table in Excel, then press Ctrl+V anywhere in this window">
                <ClipboardPaste size={14} />
                Ctrl+V to import
              </span>
              <label
                className="previous-service-import-button"
                title="Upload a CSV with columns: From, To, Designation, Status, Salary, Station, W/O Pay, Date/Cause"
              >
                <FileUp size={15} />
                CSV Import
                <input type="file" accept=".csv,text/csv,text/plain" onClick={(event) => event.stopPropagation()} onChange={handleFileImport} hidden />
              </label>
              <button type="button" className="previous-service-add-row" onClick={addRecord} disabled={saving}>
                <Plus size={16} />
                Add Record
              </button>
            </div>
          </div>

          {showPasteBox && (
            <div className="previous-service-pastebox">
              <textarea
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
                placeholder="Paste the copied table here (header row + record rows), then click Import."
                rows={5}
              />
              <div className="previous-service-pastebox-actions">
                <button
                  type="button"
                  className="previous-service-pastebox-import"
                  onClick={async () => {
                    if (!pasteText.trim()) {
                      setError("Paste the table text first.");
                      return;
                    }
                    await handleImportText(pasteText);
                    setPasteText("");
                    setShowPasteBox(false);
                  }}
                >
                  Import
                </button>
                <button type="button" className="previous-service-pastebox-cancel" onClick={() => setShowPasteBox(false)}>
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

              <thead>
                <tr>
                  <th rowSpan={2} className="ps-th-number">No.</th>
                  <th colSpan={2}>
                    SERVICES
                    <span className="previous-service-th-subtitle">(Inclusive Dates)</span>
                  </th>
                  <th colSpan={3}>RECORD OF APPOINTMENT</th>
                  <th>OFFICE ENTITY/DIVISION</th>
                  <th>L/V ABS</th>
                  <th>SEPARATION</th>
                  <th rowSpan={2} aria-label="Actions" />
                </tr>
                <tr>
                  <th>From</th>
                  <th>To</th>
                  <th>Designation</th>
                  <th>Status</th>
                  <th>Salary</th>
                  <th>Station/Place of Assignment</th>
                  <th>W/O Pay</th>
                  <th>Date / Cause</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <td className="previous-service-row-number">{rowIndex + 1}</td>
                    <td>
                      <DatePicker type="date" value={row.dateFrom} onChange={(event) => updateCell(rowIndex, "dateFrom", event.target.value)} placeholder="Date From" forceBelow />
                    </td>
                    <td>
                      <DatePicker type="date" value={row.dateTo} onChange={(event) => updateCell(rowIndex, "dateTo", event.target.value)} placeholder="Date To" forceBelow />
                    </td>
                    <td className="previous-service-combo-cell">
                      <ServiceComboField
                        value={row.designation}
                        options={designationOptions}
                        onSelect={(value) => updateCell(rowIndex, "designation", value)}
                        disabled={loadingOptions}
                        invalid={showRequiredErrors && !row.designation}
                        ariaLabel={`Designation for record ${rowIndex + 1}`}
                        allowFreeText
                      />
                    </td>
                    <td className="previous-service-combo-cell">
                      <ServiceComboField
                        value={row.employmentStatusId}
                        options={statusOptions}
                        onSelect={(value) => updateCell(rowIndex, "employmentStatusId", value)}
                        disabled={loadingOptions}
                        invalid={showRequiredErrors && !row.employmentStatusId}
                        ariaLabel={`Status for record ${rowIndex + 1}`}
                      />
                    </td>
                    <td>
                      <ServiceTextField value={row.salary} onChange={(event) => updateCell(rowIndex, "salary", event.target.value)} aria-label={`Salary for record ${rowIndex + 1}`} placeholder="Enter salary" invalid={showRequiredErrors && !row.salary.trim()} />
                    </td>
                    <td>
                      <ServiceTextField value={row.station} onChange={(event) => updateCell(rowIndex, "station", event.target.value)} aria-label={`Station for record ${rowIndex + 1}`} placeholder="Type station" invalid={showRequiredErrors && !row.station.trim()} />
                    </td>
                    <td>
                      <ServiceTextField value={row.leaveWithoutPay} onChange={(event) => updateCell(rowIndex, "leaveWithoutPay", event.target.value)} aria-label={`Leave without pay for record ${rowIndex + 1}`} invalid={showRequiredErrors && !row.leaveWithoutPay.trim()} />
                    </td>
                    <td className="previous-service-separation-cell">
                      <ServiceTextField value={row.separation} onChange={(event) => updateCell(rowIndex, "separation", event.target.value)} aria-label={`Separation for record ${rowIndex + 1}`} placeholder="Date / Cause" invalid={showRequiredErrors && !row.separation.trim()} />
                      {!hasExistingOriginal && (
                        <label className="previous-service-oa-flag">
                          <button
                            type="button"
                            className={`previous-service-oa-icon${row.isOriginalAppointment ? " previous-service-oa-icon-active" : ""}`}
                            onClick={() => updateOriginalFlag(rowIndex, !row.isOriginalAppointment)}
                            title="Mark as Original Appointment"
                            aria-pressed={Boolean(row.isOriginalAppointment)}
                            aria-label={`Original Appointment for record ${rowIndex + 1}`}
                          >
                            <Flag
                              size={13}
                              fill={row.isOriginalAppointment ? "currentColor" : "none"}
                            />
                          </button>
                          Original Appointment
                        </label>
                      )}
                    </td>
                    <td className="previous-service-row-actions">
                      <button type="button" className="previous-service-remove-row" onClick={() => removeRecord(rowIndex)} disabled={rows.length === 1 || saving} aria-label={`Remove record ${rowIndex + 1}`} title="Remove record">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="previous-service-actions">
            <button type="button" className="previous-service-cancel" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="previous-service-save" disabled={saving || loadingOptions}>
              {saving ? "Saving..." : "Save All"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}