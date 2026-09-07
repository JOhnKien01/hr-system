import { useState } from "react";
import "../styles/components/ServiceRecordTable.css";
import { updateServiceRecord } from "../api/employeeApi";
import DatePicker from "../components/DatePicker";

export default function ServiceRecordTable({ records = [], employeeId, onUpdated }) {
  const [editingSeparation, setEditingSeparation] = useState(null);
  const [separationDate, setSeparationDate] = useState("");
  const [separationCause, setSeparationCause] = useState("");
  const [saving, setSaving] = useState(false);

  const startEditSeparation = (record) => {
    setEditingSeparation(record.service_record_id);
    setSeparationDate(record.separation_date_raw || "");
    setSeparationCause(record.separation_cause || "");
  };

  const cancelEditSeparation = () => {
    setEditingSeparation(null);
    setSeparationDate("");
    setSeparationCause("");
  };

  const saveSeparation = async (srId) => {
    setSaving(true);
    try {
      await updateServiceRecord(employeeId, srId, {
        separation_date: separationDate || null,
        separation_cause: separationCause || null,
      });
      setEditingSeparation(null);
      if (onUpdated) onUpdated();
    } catch (err) {
      alert(`Failed to update separation: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatDateTo = (value) => {
    if (!value) return "Present";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatSalary = (value) => {
    if (value === null || value === undefined || value === "") return "—";
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    return num.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  return (
    <div className="service-table-wrapper">
      <table className="service-table">
        <thead>
          <tr>
            <th colSpan="2">SERVICES
                <br />
                <br/>
                     <span className="table-subtitle">(Inclusive Dates)</span>
            </th>
            <th colSpan="3">RECORD OF APPOINTMENT</th>
            <th>OFFICE ENTITY/DIVISION</th>
            <th>L/V ABS</th>
            <th>SEPARATION</th>
          </tr>

          <tr>
            <th>From</th>
            <th>To</th>

            <th>Designation</th>
            <th>Status</th>
            <th>Salary</th>

            <th>Station / Place of Assignment</th>

            <th>W/O Pay</th>

            <th>Date / Cause</th>
          </tr>
        </thead>

        <tbody>
          {records.length === 0 ? (
            <tr>
              <td colSpan="8" className="empty-row">
                No service record available.
              </td>
            </tr>
          ) : (
            records.map((record, index) => (
              <tr key={index}>
                <td>{formatDate(record.date_from)}</td>
                <td>{formatDateTo(record.date_to)}</td>
                <td>{record.designation}</td>
                <td>{record.status}</td>
                <td>{formatSalary(record.salary)}</td>
                <td>{record.station}</td>
                <td>{record.leave_without_pay}</td>
                <td>
                  {editingSeparation === record.service_record_id ? (
                    <div className="separation-edit">
                      <DatePicker
                        type="date"
                        value={separationDate}
                        onChange={(e) => setSeparationDate(e.target.value)}
                        className="separation-input"
                      />
                      <input
                        type="text"
                        placeholder="Cause"
                        value={separationCause}
                        onChange={(e) => setSeparationCause(e.target.value)}
                        className="separation-input"
                      />
                      <div className="separation-actions">
                        <button
                          type="button"
                          className="separation-save"
                          onClick={() => saveSeparation(record.service_record_id)}
                          disabled={saving}
                        >
                          {saving ? "Saving…" : "Save"}
                        </button>
                        <button
                          type="button"
                          className="separation-cancel"
                          onClick={cancelEditSeparation}
                          disabled={saving}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span
                      className="separation-display"
                      onClick={() => startEditSeparation(record)}
                      title="Click to edit separation"
                    >
                      {record.separation_date && record.separation_cause
                        ? `${formatDate(record.separation_date)} / ${record.separation_cause}`
                        : record.separation_date
                        ? formatDate(record.separation_date)
                        : record.separation_cause || "—"}
                    </span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
