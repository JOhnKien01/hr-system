import { Fragment, useEffect, useRef, useState } from "react";
import { Check, Ellipsis, Eye, History, Loader2, Pencil, X } from "lucide-react";
import { formatDisplayDate } from "../utils/date";
import { dateInputValue } from "../utils/dateInput";
import { showError } from "../utils/toast";
import AutoGrowTextarea from "./AutoGrowTextarea";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

// The PARTICULARS block is five leave-type day columns. They describe the
// entry; they never feed the VL/SL balance computation.
const PARTICULARS_FIELDS = [
  { key: "vlFlDays", label: "VL/FL" },
  { key: "slDays", label: "SL" },
  { key: "splDays", label: "SPL" },
  { key: "wlDays", label: "WL" },
  { key: "othersDays", label: "Others" },
];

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
    period: (values.effectiveDate || record?.period || "").slice(0, 7),
    reason: "",
    ...Object.fromEntries(
      PARTICULARS_FIELDS.map(({ key }) => [
        key,
        record?.[key] === null || record?.[key] === undefined ? "" : String(record[key]),
      ])
    ),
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

  for (const { key, label } of PARTICULARS_FIELDS) {
    const value = draft[key];
    if (value === "" || value === undefined) continue;
    if (!Number.isFinite(Number(value))) {
      errors[key] = `${label} days must be a valid number.`;
    } else if (Number(value) < 0) {
      errors[key] = `${label} days must not be negative.`;
    }
  }

  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";
  if (draft.effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.effectiveDate)) {
    errors.effectiveDate = "Enter a valid date taken.";
  }

  return errors;
}

// =========================================================================
// NEW ROW (inline creation)
//
// The new row is a draft only: nothing is written until Save. Both leave
// types can be filled in the same row, and the balances stay read-only -
// they are projected from the backend summary and recalculated by the
// server when the entry is saved.
// =========================================================================

const currentMonth = () => new Date().toISOString().slice(0, 7);

function emptyNewDraft(period) {
  const month = /^\d{4}-\d{2}$/.test(period || "") ? period : currentMonth();
  return {
    period: month,
    dateTaken: `${month}-01`,
    reference: "",
    vlFlDays: "",
    slDays: "",
    splDays: "",
    wlDays: "",
    othersDays: "",
    vlEarned: "",
    vlAbsWithPay: "",
    vlAbsWithoutPay: "",
    slEarned: "",
    slAbsWithPay: "",
    slAbsWithoutPay: "",
  };
}

function draftNumber(draft, field) {
  return draft[field] === "" ? 0 : Number(draft[field]);
}

// One ledger line per leave type that has a value. Absences make the line a
// deduction; credits alone are an adjustment, which the backend requires a
// reason for.
function newRowLines(draft) {
  const lines = [];
  for (const prefix of ["vl", "sl"]) {
    const earned = draftNumber(draft, `${prefix}Earned`);
    const absenceWithPay = draftNumber(draft, `${prefix}AbsWithPay`);
    const absenceWithoutPay = draftNumber(draft, `${prefix}AbsWithoutPay`);
    const touched = [earned, absenceWithPay, absenceWithoutPay].some(
      (value) => Number.isFinite(value) && value !== 0
    );
    if (!touched) continue;
    lines.push({
      leaveType: prefix.toUpperCase(),
      earned: Number.isFinite(earned) ? earned : 0,
      absenceWithPay: Number.isFinite(absenceWithPay) ? absenceWithPay : 0,
      absenceWithoutPay: Number.isFinite(absenceWithoutPay) ? absenceWithoutPay : 0,
      transactionType:
        absenceWithPay + absenceWithoutPay > 0 ? "LEAVE_DEDUCTION" : "ADJUSTMENT",
    });
  }
  return lines;
}

function validateNewDraft(draft) {
  const errors = {};
  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";
  if (!draft.particulars.trim()) errors.particulars = "Particulars are required.";
  if (draft.dateTaken && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dateTaken)) {
    errors.dateTaken = "Enter a valid date taken.";
  }

  for (const [field, label] of [
    ["vlEarned", "VL earned"],
    ["vlAbsWithPay", "VL absence with pay"],
    ["vlAbsWithoutPay", "VL absence without pay"],
    ["slEarned", "SL earned"],
    ["slAbsWithPay", "SL absence with pay"],
    ["slAbsWithoutPay", "SL absence without pay"],
  ]) {
    const value = draft[field];
    if (value === "") continue;
    if (!Number.isFinite(Number(value))) {
      errors[field] = `${label} must be a valid number.`;
    } else if (Number(value) < 0) {
      errors[field] = `${label} must not be negative.`;
    }
  }

  for (const { key, label } of PARTICULARS_FIELDS) {
    const value = draft[key];
    if (value === "") continue;
    if (!Number.isFinite(Number(value))) {
      errors[key] = `${label} days must be a valid number.`;
    } else if (Number(value) < 0) {
      errors[key] = `${label} days must not be negative.`;
    }
  }

  if (newRowLines(draft).length === 0) {
    errors.values = "Enter earned credits or absence days.";
  }

  return errors;
}

function projectedBalance(summaryValue, earned, absenceWithPay) {
  const base = Number(summaryValue || 0);
  const credits = earned === "" ? 0 : Number(earned);
  const used = absenceWithPay === "" ? 0 : Number(absenceWithPay);
  if (!Number.isFinite(credits) || !Number.isFinite(used)) return base;
  return Number((base + credits - used).toFixed(3));
}

function NewLedgerRow({
  rowRef,
  draft,
  errors,
  saving,
  summary,
  onChange,
  onPeriodChange,
  onDateChange,
  onSave,
  onCancel,
}) {
  const projectedVl = projectedBalance(summary?.vl, draft.vlEarned, draft.vlAbsWithPay);
  const projectedSl = projectedBalance(summary?.sl, draft.slEarned, draft.slAbsWithPay);

  const particularsCell = ({ key, label }) => (
    <td key={key} className="leave-num leave-particulars-count">
      <div className="leave-inline-cell">
        <input
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          placeholder="0"
          className={
            errors[key]
              ? "leave-inline-input leave-inline-input--invalid"
              : "leave-inline-input"
          }
          value={draft[key]}
          disabled={saving}
          aria-label={`${label} days`}
          onChange={(event) => onChange(key, event.target.value)}
        />
        {errors[key] && <small className="leave-inline-error">{errors[key]}</small>}
      </div>
    </td>
  );

  const numberCell = (field, label) => (
    <td className="leave-num">
      <div className="leave-inline-cell">
        <input
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          placeholder="0"
          className={
            errors[field]
              ? "leave-inline-input leave-inline-input--invalid"
              : "leave-inline-input"
          }
          value={draft[field]}
          disabled={saving}
          aria-label={label}
          onChange={(event) => onChange(field, event.target.value)}
        />
        {errors[field] && <small className="leave-inline-error">{errors[field]}</small>}
      </div>
    </td>
  );

  return (
    <tr ref={rowRef} className="service-record-editing leave-new-row">
        <td className="leave-period">
          <div className="leave-inline-cell">
            <input
              type="month"
              className={
                errors.period
                  ? "leave-inline-input leave-inline-input--invalid"
                  : "leave-inline-input"
              }
              value={draft.period}
              disabled={saving}
              aria-label="Period"
              onChange={(event) => onPeriodChange(event.target.value)}
            />
            {errors.period && <small className="leave-inline-error">{errors.period}</small>}
          </div>
        </td>

        {PARTICULARS_FIELDS.map(particularsCell)}

        {numberCell("vlEarned", "VL earned")}
        {numberCell("vlAbsWithPay", "VL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--vl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedVl.toFixed(3)}
        </td>
        {numberCell("vlAbsWithoutPay", "VL absence without pay")}

        {numberCell("slEarned", "SL earned")}
        {numberCell("slAbsWithPay", "SL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--sl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedSl.toFixed(3)}
        </td>
        {numberCell("slAbsWithoutPay", "SL absence without pay")}

        <td className="leave-date leave-date-action">
          <div className="leave-inline-cell leave-inline-cell--stacked">
            <input
              type="text"
              className={
                errors.dateTaken
                  ? "leave-inline-input leave-inline-input--invalid"
                  : "leave-inline-input"
              }
              value={draft.dateTaken}
              disabled={saving}
              aria-label="Taken on"
              placeholder="YYYY-MM-DD"
              onChange={(event) => onDateChange(event.target.value)}
            />
            {errors.dateTaken && (
              <small className="leave-inline-error">{errors.dateTaken}</small>
            )}
            <input
              type="text"
              className="leave-inline-input"
              value={draft.reference}
              disabled={saving}
              aria-label="Application for Leave"
              placeholder="Application for Leave"
              onChange={(event) => onChange("reference", event.target.value)}
            />
          </div>
        </td>

        <td className="service-record-actions leave-actions">
          <div className="service-record-edit-actions">
            <button
              type="button"
              className="service-action-save"
              onClick={onSave}
              disabled={saving}
              title="Save new entry"
              aria-label="Save new entry"
            >
              {saving ? <Loader2 size={16} className="spinner" /> : <Check size={16} />}
            </button>
            <button
              type="button"
              className="service-action-cancel"
              onClick={onCancel}
              disabled={saving}
              title="Cancel new entry"
              aria-label="Cancel new entry"
            >
              <X size={16} />
            </button>
          </div>
        </td>
      </tr>
  );
}

export default function LeaveLedgerTable({
  records,
  summary = {},
  newRowRequest = 0,
  defaultPeriod,
  onCreate,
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
  const [newDraft, setNewDraft] = useState(null);
  const [newErrors, setNewErrors] = useState({});
  const [savingNew, setSavingNew] = useState(false);
  const menuRef = useRef(null);
  const newRowRef = useRef(null);
  const handledRequest = useRef(newRowRequest);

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

  // The Add button in the tab header asks this table to open a blank row.
  useEffect(() => {
    if (!newRowRequest || newRowRequest === handledRequest.current) return;
    handledRequest.current = newRowRequest;
    if (editingId || newDraft) {
      showError("Save or cancel the row you are editing first.", { key: "leave" });
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the inline row requested by the Add button
    setNewDraft(emptyNewDraft(defaultPeriod));
    setNewErrors({});
  }, [newRowRequest, editingId, newDraft, defaultPeriod]);

  // The draft is the last row, so a long ledger would hide it below the fold.
  useEffect(() => {
    if (newDraft && newRowRef.current) {
      newRowRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [newDraft]);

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
    if (newDraft) {
      showError("Save or cancel the new row first.", { key: "leave" });
      return;
    }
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

  // Period and date taken describe the same month, so whichever the user
  // changes, the saved row (which derives its period from the date) agrees.
  const updateEditPeriod = (value) => {
    setDraft((previous) => ({
      ...previous,
      period: value,
      effectiveDate: /^\d{4}-\d{2}$/.test(value)
        ? `${value}-${previous.effectiveDate.slice(8, 10) || "01"}`
        : previous.effectiveDate,
    }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.period;
      delete next.effectiveDate;
      return next;
    });
  };

  const updateEditDate = (value) => {
    setDraft((previous) => ({
      ...previous,
      effectiveDate: value,
      period: /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : previous.period,
    }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.effectiveDate;
      delete next.period;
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
        effectiveDate: draft.effectiveDate || `${draft.period}-01`,
        reason: draft.reason.trim(),
        ...Object.fromEntries(
          PARTICULARS_FIELDS.map(({ key }) => [
            key,
            draft[key] === "" ? null : toNum(draft[key]),
          ])
        ),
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

  const cancelNewRow = () => {
    if (savingNew) return;
    setNewDraft(null);
    setNewErrors({});
  };

  const updateNewField = (field, value) => {
    setNewDraft((previous) => ({ ...previous, [field]: value }));
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      // "Enter earned credits or absence days" stops applying as soon as a
      // leave amount is typed.
      if (
        ["vlEarned", "vlAbsWithPay", "vlAbsWithoutPay", "slEarned", "slAbsWithPay", "slAbsWithoutPay"].includes(field)
      ) {
        delete next.values;
      }
      return next;
    });
  };

  // The period and the date taken always describe the same month, so the
  // saved row (which derives its period from the date) never disagrees.
  const updateNewPeriod = (value) => {
    setNewDraft((previous) => ({
      ...previous,
      period: value,
      dateTaken: /^\d{4}-\d{2}$/.test(value)
        ? `${value}-${previous.dateTaken.slice(8, 10) || "01"}`
        : previous.dateTaken,
    }));
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next.period;
      delete next.dateTaken;
      return next;
    });
  };

  const updateNewDate = (value) => {
    setNewDraft((previous) => ({
      ...previous,
      dateTaken: value,
      period: /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : previous.period,
    }));
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next.dateTaken;
      delete next.period;
      return next;
    });
  };

  const handleSaveNew = async () => {
    if (savingNew || !newDraft || !onCreate) return;
    const nextErrors = validateNewDraft(newDraft);
    setNewErrors(nextErrors);
    if (nextErrors.values) showError(nextErrors.values, { key: "leave" });
    if (Object.keys(nextErrors).length > 0) return;

    setSavingNew(true);
    try {
      // The table no longer has a description cell, so the PARTICULARS block
      // itself describes the entry.
      const particulars =
        PARTICULARS_FIELDS
          .filter(({ key }) => newDraft[key] !== "" && Number(newDraft[key]) !== 0)
          .map(({ key, label }) => `${label} ${Number(newDraft[key]).toFixed(3)}`)
          .join(", ") || "Leave ledger entry";
      await onCreate({
        effectiveDate: newDraft.dateTaken || `${newDraft.period}-01`,
        particulars,
        referenceNumber: newDraft.reference.trim(),
        // The row has no separate reason field; the server requires one for
        // credit-only (adjustment) lines, so the particulars explain it.
        reason: particulars,
        lines: newRowLines(newDraft),
        ...Object.fromEntries(
          PARTICULARS_FIELDS.map(({ key }) => [
            key,
            newDraft[key] === "" ? null : toNum(newDraft[key]),
          ])
        ),
      });
      setNewDraft(null);
      setNewErrors({});
    } catch (err) {
      // Keep the row and everything typed into it so the user can retry.
      showError(err?.message || "Failed to save the leave ledger entry.", {
        key: "leave",
      });
    } finally {
      setSavingNew(false);
    }
  };

  const numberCell = (record, field, leaveType, display) => {
    const editing = editingId === record.id && editLineType === leaveType;
    if (!editing) return <td className="leave-num">{display}</td>;
    return (
      <td className="leave-num">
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
          <col className="leave-col-part-vlfl" />
          <col className="leave-col-part-sl" />
          <col className="leave-col-part-spl" />
          <col className="leave-col-part-wl" />
          <col className="leave-col-part-others" />
          <col className="leave-col-vl-earned" />
          <col className="leave-col-vl-abs-w-pay" />
          <col className="leave-col-vl-balance" />
          <col className="leave-col-vl-abs-w-o-pay" />
          <col className="leave-col-sl-earned" />
          <col className="leave-col-sl-abs-w-pay" />
          <col className="leave-col-sl-balance" />
          <col className="leave-col-sl-abs-w-o-pay" />
          <col className="leave-col-date-action" />
          <col className="leave-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>Period</th>
            <th colSpan={5} className="leave-colgroup">Particulars</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--vl">Vacation Leave (VL)</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--sl">Sick Leave (SL)</th>
            <th className="leave-colgroup leave-colgroup--da">Date &amp; Action</th>
            <th rowSpan={2} className="service-actions-header"></th>
          </tr>
          <tr>
            {PARTICULARS_FIELDS.map(({ key, label }) => (
              <th key={key} className="leave-sub leave-particulars-head">{label}</th>
            ))}
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--vl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--sl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub leave-date-action">
              <span>Taken on</span>
              <span>Application for Leave</span>
            </th>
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
                  <td className="leave-period">
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <input
                          type="month"
                          className={
                            errors.period
                              ? "leave-inline-input leave-inline-input--invalid"
                              : "leave-inline-input"
                          }
                          value={draft.period}
                          disabled={saving}
                          aria-label="Period"
                          onChange={(event) => updateEditPeriod(event.target.value)}
                        />
                        {errors.period && (
                          <small className="leave-inline-error">{errors.period}</small>
                        )}
                      </div>
                    ) : record.effectiveDate ? (
                      record.effectiveDate.slice(0, 7)
                    ) : (
                      ""
                    )}
                  </td>
                  {PARTICULARS_FIELDS.map(({ key, label }) => (
                    <td key={key} className="leave-num leave-particulars-count">
                      {isEditing ? (
                        <div className="leave-inline-cell">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            inputMode="decimal"
                            className={
                              errors[key]
                                ? "leave-inline-input leave-inline-input--invalid"
                                : "leave-inline-input"
                            }
                            value={draft[key]}
                            disabled={saving}
                            aria-label={`${label} days`}
                            onChange={(event) => updateField(key, event.target.value)}
                          />
                          {errors[key] && (
                            <small className="leave-inline-error">{errors[key]}</small>
                          )}
                        </div>
                      ) : record[key] === null || record[key] === undefined ? (
                        ""
                      ) : (
                        Number(record[key]).toFixed(3)
                      )}
                    </td>
                  ))}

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
                  <td className="leave-num leave-balance leave-balance--vl">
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
                  <td className="leave-num leave-balance leave-balance--sl">
                    {Number(record.slBalance || 0).toFixed(3)}
                  </td>
                  {numberCell(
                    record,
                    "absenceWithoutPay",
                    "SL",
                    Number(record.slAbsWithoutPay || 0).toFixed(3)
                  )}

                  <td className="leave-date leave-date-action">
                    {isEditing ? (
                      <div className="leave-inline-cell leave-inline-cell--stacked">
                        <input
                          type="text"
                          className={
                            errors.effectiveDate
                              ? "leave-inline-input leave-inline-input--invalid"
                              : "leave-inline-input"
                          }
                          value={draft.effectiveDate}
                          disabled={saving}
                          aria-label="Taken on"
                          placeholder="YYYY-MM-DD"
                          onChange={(event) => updateEditDate(event.target.value)}
                        />
                        {errors.effectiveDate && (
                          <small className="leave-inline-error">{errors.effectiveDate}</small>
                        )}
                        <input
                          type="text"
                          className="leave-inline-input"
                          value={draft.reference}
                          disabled={saving}
                          aria-label="Application for Leave"
                          placeholder="Application for Leave"
                          onChange={(event) => updateField("reference", event.target.value)}
                        />
                      </div>
                    ) : (
                      <>
                        <span className="leave-date-action__date">
                          {record.effectiveDate ? formatDisplayDate(record.effectiveDate) : ""}
                        </span>
                        <span className="leave-date-action__ref">
                          {record.reference || ""}
                        </span>
                      </>
                    )}
                  </td>

                  <td className="service-record-actions leave-actions">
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
                    <td colSpan={16}>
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
                          <AutoGrowTextarea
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

          {newDraft && (
            <NewLedgerRow
              rowRef={newRowRef}
              draft={newDraft}
              errors={newErrors}
              saving={savingNew}
              summary={summary}
              onChange={updateNewField}
              onPeriodChange={updateNewPeriod}
              onDateChange={updateNewDate}
              onSave={handleSaveNew}
              onCancel={cancelNewRow}
            />
          )}

          {!newDraft && records.length === 0 && (
            <tr>
              <td colSpan={16} className="leave-empty">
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
              Boolean(editingId) ||
              Boolean(newDraft)
            }
            title={
              newDraft
                ? "Save or cancel the new row first"
                : editingId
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
