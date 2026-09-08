import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, MoreVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import "../styles/components/ServiceRecordTable.css";
import { deleteServiceRecord, getDropdownOptions, updateServiceRecord } from "../api/employeeApi";
import ConfirmDialog from "./ConfirmDialog";
import DatePicker from "../components/DatePicker";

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
    separation_date: toDateValue(record.separation_date_raw || record.separation_date),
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
  const [editingSeparation, setEditingSeparation] = useState(null);
  const [separationValues, setSeparationValues] = useState({ date: "", cause: "" });
  const [dropdowns, setDropdowns] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });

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

  useEffect(() => {
    if (openMenuId === null) return undefined;

    const closeMenu = (event) => {
      if (
        !event.target.closest(".service-row-action-menu") &&
        !event.target.closest(".service-row-menu-trigger")
      ) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpenMenuId(null);
    };

    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  const updateField = (field, value) => {
    setEditValues((previous) => ({ ...previous, [field]: value }));
  };

  const startEdit = (record) => {
    cancelSeparationEdit();
    setOpenMenuId(null);
    setEditingId(record.service_record_id);
    setEditValues(getEditValues(record));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues(null);
  };

  const startEditSeparation = (record) => {
    setEditingSeparation(record.service_record_id);
    setSeparationValues({
      date: toDateValue(record.separation_date_raw || record.separation_date),
      cause: record.separation_cause || "",
    });
  };

  const cancelSeparationEdit = () => {
    setEditingSeparation(null);
    setSeparationValues({ date: "", cause: "" });
  };

  const saveSeparation = async (record) => {
    setSaving(true);
    try {
      await updateServiceRecord(employeeId, record.service_record_id, {
        ...getEditValues(record),
        separation_date: separationValues.date || null,
        separation_cause: separationValues.cause || null,
      });
      cancelSeparationEdit();
      if (onUpdated) onUpdated();
    } catch (err) {
      alert(`Failed to update separation: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      await updateServiceRecord(employeeId, editingId, {
        ...editValues,
        salary: normalizeSalary(editValues.salary),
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

  const openActionMenu = (event, recordId) => {
    if (openMenuId === recordId) {
      setOpenMenuId(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = 86;
    setMenuPosition({
      top: rect.bottom + menuHeight > window.innerHeight
        ? Math.max(8, rect.top - menuHeight - 6)
        : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 150)),
    });
    setOpenMenuId(recordId);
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

  const renderDateEditor = (field) => (
    <DatePicker
      type="date"
      value={editValues[field]}
      onChange={(event) => updateField(field, event.target.value)}
    />
  );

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
              return (
                <tr key={record.service_record_id} className={isEditing ? "service-record-editing" : undefined}>
                  {isEditing ? (
                    <>
                      <td>{renderDateEditor("date_from")}</td>
                      <td>{renderDateEditor("date_to")}</td>
                      <td><input type="text" value={editValues.designation} onChange={(event) => updateField("designation", event.target.value)} /></td>
                      <td>
                        <select value={editValues.employment_status_id} onChange={(event) => updateField("employment_status_id", event.target.value)}>
                          <option value="">Select</option>
                          {(dropdowns?.employmentStatuses || []).map((status) => (
                            <option key={status.employment_status_id} value={status.employment_status_id}>{status.employment_status_name}</option>
                          ))}
                        </select>
                      </td>
                      <td><input type="text" value={editValues.salary} onChange={(event) => updateField("salary", event.target.value)} /></td>
                      <td>
                        <select value={editValues.place_of_assignment_id} onChange={(event) => updateField("place_of_assignment_id", event.target.value)}>
                          <option value="">Select</option>
                          {(dropdowns?.placesOfAssignment || []).map((place) => (
                            <option key={place.place_id} value={place.place_id}>{place.place_name}</option>
                          ))}
                        </select>
                      </td>
                      <td><input type="text" value={editValues.leave_without_pay} onChange={(event) => updateField("leave_without_pay", event.target.value)} /></td>
                      <td>
                        <div className="service-separation-edit-fields">
                          {renderDateEditor("separation_date")}
                          <input type="text" placeholder="Cause" value={editValues.separation_cause} onChange={(event) => updateField("separation_cause", event.target.value)} />
                        </div>
                      </td>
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
                      <td>
                        {editingSeparation === record.service_record_id ? (
                          <div className="separation-edit">
                            <DatePicker type="date" value={separationValues.date} onChange={(event) => setSeparationValues((previous) => ({ ...previous, date: event.target.value }))} />
                            <input type="text" placeholder="Cause" value={separationValues.cause} onChange={(event) => setSeparationValues((previous) => ({ ...previous, cause: event.target.value }))} />
                            <div className="separation-actions">
                              <button type="button" className="separation-save" onClick={() => saveSeparation(record)} disabled={saving}>Save</button>
                              <button type="button" className="separation-cancel" onClick={cancelSeparationEdit} disabled={saving}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <span className="separation-display" onClick={() => startEditSeparation(record)} title="Click to edit separation">
                            {record.separation_date && record.separation_cause
                              ? `${formatDate(record.separation_date)} / ${record.separation_cause}`
                              : record.separation_date
                              ? formatDate(record.separation_date)
                              : record.separation_cause || "—"}
                          </span>
                        )}
                      </td>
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
                      <button
                        type="button"
                        className="service-row-menu-trigger"
                        onClick={(event) => openActionMenu(event, record.service_record_id)}
                        title="Row actions"
                        aria-label={`Actions for service record ${record.service_record_id}`}
                        aria-expanded={openMenuId === record.service_record_id}
                      >
                        <MoreVertical size={18} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {openMenuId !== null && createPortal(
        <div
          className="service-row-action-menu"
          style={{ top: menuPosition.top, left: menuPosition.left }}
          role="menu"
        >
          <button type="button" onClick={() => startEdit(records.find((record) => record.service_record_id === openMenuId))} title="Edit service record">
            <Pencil size={15} />
            <span>Edit</span>
          </button>
          <button type="button" className="service-row-action-delete" onClick={() => { setDeleteTarget(records.find((record) => record.service_record_id === openMenuId)); setOpenMenuId(null); }} title="Delete service record">
            <Trash2 size={15} />
            <span>Delete</span>
          </button>
        </div>,
        document.body,
      )}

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
