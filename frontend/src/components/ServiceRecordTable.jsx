import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import "../styles/components/ServiceRecordTable.css";
import { deleteServiceRecord, getDropdownOptions, updateServiceRecord } from "../api/employeeApi";
import ConfirmDialog from "./ConfirmDialog";
import ServiceComboField from "./ServiceComboField";
import DatePicker from "./DatePicker";

function toDateValue(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function getEditValues(record) {
  return {
    date_from: toDateValue(record.date_from),
    date_to: toDateValue(record.date_to),
    designation: record.designation || "",
    employment_status_id: record.employment_status_id || "",
    salary: record.salary ?? "",
    place_of_assignment_id: record.place_of_assignment_id || "",
    leave_without_pay: record.leave_without_pay || "None",
    separation_date: "",
    separation_cause: record.separation_cause || "",
  };
}

function normalizeSalary(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const numericValue = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(numericValue) ? numericValue : value;
}

export default function ServiceRecordTable({ records = [], employeeId, onUpdated, onDeleted, onAdd }) {
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState(null);
  const [dropdowns, setDropdowns] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDropdownOptions()
      .then((options) => {
        if (!cancelled) setDropdowns(options);
      })
      .catch(() => {
        if (!cancelled) setDropdowns({ employmentStatuses: [], placesOfAssignment: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateField = (field, value) => {
    setEditValues((previous) => ({ ...previous, [field]: value }));
  };

  const startEdit = (record) => {
    setEditingId(record.service_record_id);
    setEditValues(getEditValues(record));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues(null);
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      await updateServiceRecord(employeeId, editingId, {
        ...editValues,
        salary: normalizeSalary(editValues.salary),
        separation_date: editValues.separation_date || null,
        separation_cause: editValues.separation_cause || null,
      });
      cancelEdit();
      if (onUpdated) onUpdated();
    } catch (err) {
      alert(`Failed to update service record: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteServiceRecord(employeeId, deleteTarget.service_record_id);
      const deletedId = deleteTarget.service_record_id;
      setDeleteTarget(null);
      if (onDeleted) {
        onDeleted(deletedId);
      } else if (onUpdated) {
        onUpdated();
      }
    } catch (err) {
      alert(`Failed to delete service record: ${err.message}`);
    } finally {
      setDeleting(false);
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

  const formatDateTo = (value) => value ? formatDate(value) : "Present";

  const formatSeparationDisplay = (date, cause) => {
    return cause || "—";
  };

  const formatSalary = (value) => {
    if (value === null || value === undefined || value === "") return "—";
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    return (
      <span className="service-salary-display">
        <span>{`₱${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</span>
        <span className="service-salary-period">PA</span>
      </span>
    );
  };

  return (
    <>
      <div className="service-table-wrapper">
        <div className="service-table-titlebar">
          <h1 className="page-title">Service Record</h1>
          <button
            type="button"
            className="service-record-add-button"
            onClick={onAdd}
          >
            <Plus size={17} />
            Add Service Record
          </button>
        </div>

        <table className="service-table">
          <colgroup>
            <col className="service-col-date" />
            <col className="service-col-date" />
            <col className="service-col-designation" />
            <col className="service-col-status" />
            <col className="service-col-salary" />
            <col className="service-col-station" />
            <col className="service-col-leave" />
            <col className="service-col-separation" />
            <col className="service-col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th colSpan="2">SERVICES<br /><br /><span className="table-subtitle">(Inclusive Dates)</span></th>
              <th colSpan="3">RECORD OF APPOINTMENT</th>
              <th>OFFICE ENTITY/DIVISION</th>
              <th>L/V ABS</th>
              <th>SEPARATION</th>
              <th rowSpan="2" className="service-actions-header" aria-label="Row actions" />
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
              <tr><td colSpan="9" className="empty-row">No service record available.</td></tr>
            ) : records.map((record) => {
              const isEditing = editingId === record.service_record_id;
              const statusOptions = (dropdowns?.employmentStatuses || []).map((s) => ({ value: s.employment_status_id, label: s.employment_status_name }));
              const placeOptions = (dropdowns?.placesOfAssignment || []).map((p) => ({ value: p.place_id, label: p.place_name }));

              return (
                <tr key={record.service_record_id} className={isEditing ? "service-record-editing" : undefined}>
                  {isEditing ? (
                    <>
                      <td>
                        <DatePicker
                          type="date"
                          value={editValues.date_from}
                          onChange={(event) => updateField("date_from", event.target.value)}
                          placeholder="Date From"
                          serviceRecordDate
                        />
                      </td>
                      <td>
                        <DatePicker
                          type="date"
                          value={editValues.date_to}
                          onChange={(event) => updateField("date_to", event.target.value)}
                          placeholder="Date To"
                          serviceRecordDate
                        />
                      </td>
                      <td><input type="text" value={editValues.designation} onChange={(event) => updateField("designation", event.target.value)} /></td>
                      <td>
                        <ServiceComboField
                          value={editValues.employment_status_id}
                          options={statusOptions}
                          onSelect={(v) => updateField("employment_status_id", v)}
                          ariaLabel="Employment status"
                          placeholder="Select"
                        />
                      </td>
                      <td><input type="text" value={editValues.salary} onChange={(event) => updateField("salary", event.target.value)} /></td>
                      <td>
                        <ServiceComboField
                          value={editValues.place_of_assignment_id}
                          options={placeOptions}
                          onSelect={(v) => updateField("place_of_assignment_id", v)}
                          ariaLabel="Place of assignment"
                          placeholder="Select"
                        />
                      </td>
                      <td><input type="text" value={editValues.leave_without_pay} onChange={(event) => updateField("leave_without_pay", event.target.value)} /></td>
                      <td><input type="text" value={editValues.separation_cause} onChange={(event) => updateField("separation_cause", event.target.value)} placeholder="Cause" /></td>
                    </>
                  ) : (
                    <>
                      <td>{formatDate(record.date_from)}</td>
                      <td>{formatDateTo(record.date_to)}</td>
                      <td>{record.designation}</td>
                      <td>{record.status}</td>
                      <td>{formatSalary(record.salary)}</td>
                      <td>{record.station}</td>
                      <td>{record.leave_without_pay}</td>
                      <td>{formatSeparationDisplay(record.separation_date, record.separation_cause)}</td>
                    </>
                  )}
                  <td className="service-record-actions">
                    {isEditing ? (
                      <div className="service-record-edit-actions">
                        <button type="button" className="service-action-save" onClick={saveEdit} disabled={saving} title="Save changes" aria-label="Save changes">
                          <Check size={16} />
                        </button>
                        <button type="button" className="service-action-cancel" onClick={cancelEdit} disabled={saving} title="Cancel editing" aria-label="Cancel editing">
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <div className="service-row-actions">
                        <button type="button" className="service-action-edit" onClick={() => startEdit(record)} title="Edit service record" aria-label="Edit service record">
                          <Pencil size={15} />
                        </button>
                        <button type="button" className="service-action-delete" onClick={() => setDeleteTarget(record)} title="Delete service record" aria-label="Delete service record">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this service record?"
        message="This will permanently remove the selected service record from the employee's history."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}