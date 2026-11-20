import { Fragment, useEffect, useRef, useState } from "react";
import { Check, Ellipsis, Eye, History, Loader2, Pencil, X } from "lucide-react";
import { formatDisplayDate } from "../utils/date";
import { dateInputValue } from "../utils/dateInput";
import { showError } from "../utils/toast";
import DatePicker from "./DatePicker";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

// A grouped row shows both VL and SL columns, but each ledger line belongs to
// one leave type. The editor works on one line at a time.
function lineValues(record, leaveType) {
  const isVl = leaveType === "VL";
  return {
    earned: toNum(isVl ? record?.vlEarned : record?.slEarned),
    absenceWithPay: toNum(isVl ? record?.vlAbsWithPay : record?.slAbsWithPay),
    absenceWithoutPay: toNum(isVl ? record?.vlAbsWithoutPay : record?.slAbsWithoutPay),
    particulars: record?.particulars || "",
    reference: record?.reference || "",
    effectiveDate: dateInputValue(record?.dateTaken || record?.effectiveDate || ""),
  };
}

function lineId(record, leaveType) {
  const line = (record?.transactions || []).find(
    (transaction) => transaction.leaveType === leaveType
  );
  return line?.leaveLedgerId ?? record?.ledgerId ?? null;
}

function draftFrom(record, leaveType) {
  const values = lineValues(record, leaveType);
  return {
    earned: String(values.earned || ""),
    absenceWithPay: String(values.absenceWithPay || ""),
    absenceWithoutPay: String(values.absenceWithoutPay || ""),
    particulars: values.particulars,
    reference: values.reference,
    effectiveDate: values.effectiveDate,
    reason: "",
  };
}

function validateDraft(draft) {
  const errors = {};
  if (!draft.particulars.trim()) errors.particulars = "Particulars are required.";
  if (draft.reason.trim().length < 5) {
    errors.reason = "Enter a reason of at least 5 characters.";
  }

  for (const [field, label] of [
    ["earned", "Earned credits"],
    ["absenceWithPay", "Absence with pay"],
    ["absenceWithoutPay", "Absence without pay"],
  ]) {
    const value = draft[field];
    if (value === "" || !Number.isFinite(Number(value))) {
      errors[field] = `${label} must be a valid number.`;
    } else if (Number(value) < 0) {
      errors[field] = `${label} must not be negative.`;
    }
  }

  if (draft.effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.effectiveDate)) {
    errors.effectiveDate = "Enter a valid date taken.";
  }

  return errors;
}

export default function LeaveLedgerTable({
  records,
  onRowAction,
  onSaveEdit,
  readOnly = false,
}) {
  const [contextMenu, setContextMenu] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editLineType, setEditLineType] = useState(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const onDoc = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setContextMenu(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setContextMenu(null); };
    const onScroll = () => setContextMenu(null);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [contextMenu]);

  const openMenu = (e, record) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 150;
    let x = rect.right + 4;
    let y = rect.top;
    if (x + menuWidth > window.innerWidth) x = Math.max(8, rect.left - menuWidth - 4);
    if (y + menuHeight > window.innerHeight) y = Math.max(8, window.innerHeight - menuHeight - 8);
    setContextMenu({ record, x, y });
  };

  const startEdit = (record) => {
    setContextMenu(null);
    const lineType = record.leaveType || record.transactions?.[0]?.leaveType || "VL";
    setEditingId(record.id);
    setEditLineType(lineType);
    setDraft(draftFrom(record, lineType));
    setErrors({});
    setSaving(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditLineType(null);
    setDraft(null);
    setErrors({});
    setSaving(false);
  };

  const updateField = (field, value) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const changeLine = (record, lineType) => {
    setEditLineType(lineType);
    setDraft((previous) => ({
      ...draftFrom(record, lineType),
      reason: previous.reason,
    }));
    setErrors({});
  };

  const handleSave = async (record) => {
    if (saving || !draft) return;
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const lineType = editLineType || record.leaveType;
      await onSaveEdit?.(record.id, {
        leaveType: lineType,
        ledgerId: lineId(record, lineType),
        earned: toNum(draft.earned),
        absenceWithPay: toNum(draft.absenceWithPay),
        absenceWithoutPay: toNum(draft.absenceWithoutPay),
        particulars: draft.particulars.trim(),
        referenceNumber: draft.reference.trim(),
        effectiveDate: draft.effectiveDate,
        reason: draft.reason.trim(),
      });
      cancelEdit();
    } catch (err) {
      showError(err?.message || "Failed to save the leave ledger entry.", {
        key: "leave",
      });
    } finally {
      setSaving(false);
    }
  };

  const numberCell = (record, field, leaveType, display) => {
    const editing = editingId === record.id && editLineType === leaveType;
    if (!editing) return <td>{display}</td>;
    return (
      <td>
        <div className="leave-inline-cell">
          <input
            type="number"
            step="0.001"
            min="0"
            className={
              errors[field]
                ? "leave-inline-input leave-inline-input--invalid"
                : "leave-inline-input"
            }
            value={draft[field]}
            disabled={saving}
            aria-label={`${leaveType} ${field}`}
            onChange={(event) => updateField(field, event.target.value)}
          />
          {errors[field] && (
            <small className="leave-inline-error">{errors[field]}</small>
          )}
        </div>
      </td>
    );
  };

  return (
    <div className="service-table-wrapper leave-ledger-wrapper">
      <table className="service-table leave-ledger">
        <colgroup>
          <col className="leave-col-period" />
          <col className="leave-col-particulars" />
          <col className="leave-col-vl-earned" />
          <col className="leave-col-vl-abs-w-pay" />
          <col className="leave-col-vl-balance" />
          <col className="leave-col-vl-abs-w-o-pay" />
          <col className="leave-col-sl-earned" />
          <col className="leave-col-sl-abs-w-pay" />
          <col className="leave-col-sl-balance" />
          <col className="leave-col-sl-abs-w-o-pay" />
          <col className="leave-col-daction-date" />
          <col className="leave-col-daction-action" />
          <col className="service-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>Period</th>
            <th rowSpan={2}>Particulars</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--vl">Vacation Leave (VL)</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--sl">Sick Leave (SL)</th>
            <th colSpan={2} rowSpan={1}>Date &amp; Action</th>
            <th rowSpan={2} className="service-actions-header"></th>
          </tr>
          <tr>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--vl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--sl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Date Taken</th>
            <th className="leave-sub">Action / Reference</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const isEditing = editingId === record.id;
            const isGrouped = (record.transactions || []).length > 1;

            return (
              <Fragment key={record.id}>
                <tr
                  className={isEditing ? "service-record-editing" : undefined}
                >
                  <td>{record.effectiveDate ? record.effectiveDate.slice(0, 7) : ""}</td>
                  <td className="leave-particulars">
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <input
                          type="text"
                          className={
                            errors.particulars
                              ? "leave-inline-input leave-inline-input--invalid"
                              : "leave-inline-input"
                          }
                          value={draft.particulars}
                          disabled={saving}
                          aria-label="Particulars"
                          onChange={(event) => updateField("particulars", event.target.value)}
                        />
                        {errors.particulars && (
                          <small className="leave-inline-error">{errors.particulars}</small>
                        )}
                      </div>
                    ) : (
                      record.particulars
                    )}
                  </td>

                  {numberCell(
                    record,
                    "earned",
                    "VL",
                    Number(record.vlEarned || 0).toFixed(3)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "VL",
                    Number(record.vlAbsWithPay || 0).toFixed(3)
                  )}
                  <td className="leave-balance leave-balance--vl">
                    {Number(record.vlBalance || 0).toFixed(3)}
                  </td>
                  {numberCell(
                    record,
                    "absenceWithoutPay",
                    "VL",
                    Number(record.vlAbsWithoutPay || 0).toFixed(3)
                  )}

                  {numberCell(
                    record,
                    "earned",
                    "SL",
                    Number(record.slEarned || 0).toFixed(3)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "SL",
                    Number(record.slAbsWithPay || 0).toFixed(3)
                  )}
                  <td className="leave-balance leave-balance--sl">
                    {Number(record.slBalance || 0).toFixed(3)}
                  </td>
                  {numberCell(
                    record,
                    "absenceWithoutPay",
                    "SL",
                    Number(record.slAbsWithoutPay || 0).toFixed(3)
                  )}

                  <td>
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <DatePicker
                          name="effectiveDate"
                          value={draft.effectiveDate}
                          onChange={(event) => updateField("effectiveDate", event.target.value)}
                          placeholder="Date Taken"
                          allowClear
                        />
                        {errors.effectiveDate && (
                          <small className="leave-inline-error">{errors.effectiveDate}</small>
                        )}
                      </div>
                    ) : record.effectiveDate ? (
                      formatDisplayDate(record.effectiveDate)
                    ) : (
                      ""
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <input
                          type="text"
                          className="leave-inline-input"
                          value={draft.reference}
                          disabled={saving}
                          aria-label="Action / Reference"
                          placeholder="—"
                          onChange={(event) => updateField("reference", event.target.value)}
                        />
                      </div>
                    ) : (
                      record.reference || ""
                    )}
                  </td>

                  <td className="service-record-actions">
                    {isEditing ? (
                      <div className="service-record-edit-actions">
                        <button
                          type="button"
                          className="service-action-save"
                          onClick={() => handleSave(record)}
                          disabled={saving}
                          title="Save changes"
                          aria-label="Save changes"
                        >
                          {saving ? <Loader2 size={16} className="spinner" /> : <Check size={16} />}
                        </button>
                        <button
                          type="button"
                          className="service-action-cancel"
                          onClick={cancelEdit}
                          disabled={saving}
                          title="Cancel editing"
                          aria-label="Cancel editing"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <div className="service-row-actions">
                        <button
                          type="button"
                          className="service-action-menu"
                          onClick={(event) => openMenu(event, record)}
                          title="Record actions"
                          aria-label="Record actions"
                          aria-haspopup="menu"
                          aria-expanded={Boolean(contextMenu && contextMenu.record === record)}
                        >
                          <Ellipsis size={16} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>

                {isEditing && (
                  <tr className="leave-inline-edit-details">
                    <td colSpan={13}>
                      <div className="leave-inline-details">
                        {isGrouped && (
                          <label className="leave-inline-field">
                            <span>Leave line</span>
                            <select
                              value={editLineType}
                              disabled={saving}
                              onChange={(event) => changeLine(record, event.target.value)}
                            >
                              {(record.transactions || []).map((line) => (
                                <option key={line.leaveLedgerId} value={line.leaveType}>
                                  {line.leaveType === "VL" ? "Vacation Leave" : "Sick Leave"}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        <label className="leave-inline-field leave-inline-field--reason">
                          <span>Reason for this change</span>
                          <textarea
                            rows={2}
                            value={draft.reason}
                            disabled={saving}
                            placeholder="e.g. Wrong number of days entered"
                            className={
                              errors.reason
                                ? "leave-inline-input leave-inline-input--invalid"
                                : "leave-inline-input"
                            }
                            onChange={(event) => updateField("reason", event.target.value)}
                          />
                          {errors.reason && (
                            <small className="leave-inline-error">{errors.reason}</small>
                          )}
                        </label>

                        <p className="leave-inline-note">
                          Previous values are kept in the change history. Save or cancel before
                          editing another row.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}

          {records.length === 0 && (
            <tr>
              <td colSpan={13} className="leave-empty">
                No leave records for this year.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {contextMenu && (
        <div
          ref={menuRef}
          className="employee-context-menu"
          style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => { onRowAction("view", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><Eye size={15} /></span>
            <span>View Record</span>
          </button>
          {/* A monthly accrual covers BOTH leave types in one entry, so it has
              no single line to edit - post an adjustment instead. */}
          <button
            type="button"
            disabled={
              readOnly ||
              contextMenu.record.transactionType === "ACCRUAL" ||
              Boolean(editingId)
            }
            title={
              editingId
                ? "Save or cancel the current edit first"
                : contextMenu.record.transactionType === "ACCRUAL"
                  ? "Monthly accruals cannot be edited. Post an adjustment instead."
                  : undefined
            }
            onClick={() => startEdit(contextMenu.record)}
          >
            <span className="context-menu-icon"><Pencil size={15} /></span>
            <span>Edit Record</span>
          </button>
          <div className="context-menu-divider" />
          <button type="button" onClick={() => { onRowAction("history", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><History size={15} /></span>
            <span>View Change History</span>
          </button>
        </div>
      )}
    </div>
  );
}
