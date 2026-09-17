import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

import { getDropdownOptions } from "../api/employeeApi";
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
});

const createEmptyRowWithStatus = (employmentStatusId = "") => ({
  ...createEmptyRow(),
  employmentStatusId,
});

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

export default function PreviousServiceForm({ onClose, onSubmit }) {
  const [rows, setRows] = useState([createEmptyRow()]);
  const [dropdowns, setDropdowns] = useState(null);
  const [defaultEmploymentStatusId, setDefaultEmploymentStatusId] = useState("");
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);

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

  const addRecord = () => {
    setRows((previous) => [...previous, createEmptyRowWithStatus(defaultEmploymentStatusId)]);
    setError(null);
  };

  const removeRecord = (rowIndex) => {
    setRows((previous) => previous.filter((_, index) => index !== rowIndex));
    setError(null);
  };

  const extractSalary = (input) => {
    if (!input || typeof input !== 'string') return null;
    const cleanInput = input.replace(/,/g, '');
    const matches = cleanInput.match(/\d+(?:\.\d+)?/g);
    if (!matches) return null;
    return Number(matches[matches.length - 1]);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setShowRequiredErrors(true);
    const requiredFields = [
      "dateFrom",
      "dateTo",
      "designation",
      "employmentStatusId",
      "salary",
      "station",
      "leaveWithoutPay",
      "separation",
    ];
    if (rows.some((row) => requiredFields.some((field) => !String(row[field] ?? "").trim()))) {
      setError("All fields are required for every service record.");
      return;
    }
    if (rows.some((row) => row.dateTo && row.dateTo < row.dateFrom)) {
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
          salary: row.salary.trim() ? extractSalary(row.salary) : null,
          placeOfAssignment: row.station.trim() || null,
          employmentStatusId: row.employmentStatusId || null,
          dateTo: row.dateTo || null,
          separation: row.separation.trim() || null,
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
            <button type="button" className="previous-service-add-row" onClick={addRecord} disabled={saving}>
              <Plus size={16} />
              Add Record
            </button>
          </div>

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
                    <td className={showRequiredErrors && !row.dateFrom ? "previous-service-required-cell" : ""}>
                      <DatePicker type="date" value={row.dateFrom} onChange={(event) => updateCell(rowIndex, "dateFrom", event.target.value)} placeholder="Date From" forceBelow />
                    </td>
                    <td className={showRequiredErrors && !row.dateTo ? "previous-service-required-cell" : ""}>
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
                    <td>
                      <ServiceTextField value={row.separation} onChange={(event) => updateCell(rowIndex, "separation", event.target.value)} aria-label={`Separation for record ${rowIndex + 1}`} placeholder="Date / Cause" invalid={showRequiredErrors && !row.separation.trim()} />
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