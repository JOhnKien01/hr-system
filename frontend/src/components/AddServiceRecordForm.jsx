import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

import { getDropdownOptions } from "../api/employeeApi";
import DatePicker from "./DatePicker";
import "../styles/components/AddServiceRecordForm.css";

const createEmptyRow = () => ({
  dateFrom: "",
  dateTo: "",
  designation: "",
  employmentStatusId: "",
  salary: "",
  station: "",
  leaveWithoutPay: "None",
  separationDate: "",
  separationCause: "",
});

export default function PreviousServiceForm({ onClose, onSubmit }) {
  const [rows, setRows] = useState([createEmptyRow()]);
  const [dropdowns, setDropdowns] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getDropdownOptions()
      .then((options) => {
        if (!cancelled) setDropdowns(options);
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
    setRows((previous) => [...previous, createEmptyRow()]);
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
    if (rows.some((row) => !row.dateFrom || !row.designation)) {
      setError("Date From and Designation are required for every record.");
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
          separationDate: row.separationDate || null,
          separationCause: row.separationCause || null,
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
    (dropdowns?.plantillaItems || []).map((item) => item.position_title).filter(Boolean),
  )];

  return (
    <div className="previous-service-overlay" role="presentation">
      <div className="previous-service-modal" role="dialog" aria-modal="true" aria-labelledby="previous-service-title">
        <div className="previous-service-header">
          <div>
            <h2 id="previous-service-title">Add Previous Service</h2>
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
              <thead>
                <tr>
                  <th>#</th>
                  <th>Date From *</th>
                  <th>Date To</th>
                  <th>Designation *</th>
                  <th>Status</th>
                  <th>Salary (PA)</th>
                  <th>Station</th>
                  <th>L/V Abs</th>
                  <th>Separation Date</th>
                  <th>Separation Cause</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <td className="previous-service-row-number">{rowIndex + 1}</td>
                    <td>
                      <DatePicker type="date" value={row.dateFrom} onChange={(event) => updateCell(rowIndex, "dateFrom", event.target.value)} />
                    </td>
                    <td>
                      <DatePicker type="date" value={row.dateTo} onChange={(event) => updateCell(rowIndex, "dateTo", event.target.value)} />
                    </td>
                    <td>
                      <select value={row.designation} onChange={(event) => updateCell(rowIndex, "designation", event.target.value)} disabled={loadingOptions} aria-label={`Designation for record ${rowIndex + 1}`}>
                        <option value="">Select</option>
                        {designationOptions.map((title) => (
                          <option key={title} value={title}>{title}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={row.employmentStatusId} onChange={(event) => updateCell(rowIndex, "employmentStatusId", event.target.value)} disabled={loadingOptions} aria-label={`Status for record ${rowIndex + 1}`}>
                        <option value="">Select</option>
                        {statuses.map((status) => (
                          <option key={status.employment_status_id} value={status.employment_status_id}>{status.employment_status_name}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input type="text" value={row.salary} onChange={(event) => updateCell(rowIndex, "salary", event.target.value)} aria-label={`Salary for record ${rowIndex + 1}`} />
                    </td>
                    <td>
                      <input type="text" value={row.station} onChange={(event) => updateCell(rowIndex, "station", event.target.value)} aria-label={`Station for record ${rowIndex + 1}`} placeholder="Type station" />
                    </td>
                    <td>
                      <input type="text" value={row.leaveWithoutPay} onChange={(event) => updateCell(rowIndex, "leaveWithoutPay", event.target.value)} aria-label={`Leave without pay for record ${rowIndex + 1}`} />
                    </td>
                    <td>
                      <DatePicker type="date" value={row.separationDate} onChange={(event) => updateCell(rowIndex, "separationDate", event.target.value)} />
                    </td>
                    <td>
                      <input type="text" value={row.separationCause} onChange={(event) => updateCell(rowIndex, "separationCause", event.target.value)} aria-label={`Separation cause for record ${rowIndex + 1}`} />
                    </td>
                    <td>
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
