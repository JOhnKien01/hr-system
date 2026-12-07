import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Flag, Ellipsis, Lock, Pencil, ScrollText, ShieldOff, Trash2, TrendingUp, X } from "lucide-react";
import "../../styles/components/ServiceRecordTable.css";
import "../../styles/pages/Employees.css";
import "../../styles/components/Suspension.css";
import {
  formatSuspensionDuration,
  getSuspensionEnd,
  getSuspensionStart,
  getSuspensionStatus,
} from "../../utils/suspensionStatus";
import { getDropdownOptions, removeServiceRecordSeparation, updateServiceRecord, voidServiceRecord } from "../../api/employeeApi";
import { formatDisplayDate } from "../../utils/date";
import { showError, showSuccess, showWarning } from "../../utils/toast";
import ConfirmDialog from "../ui/ConfirmDialog";
import NotSpecified from "../ui/NotSpecified";
import ServiceRecordAuthDialog from "./ServiceRecordAuthDialog";
import useServiceRecordAuth from "../../hooks/useServiceRecordAuth";
import ServiceComboField from "../ui/ServiceComboField";
import { CheckboxCheckIcon } from "../employees/EmployeeRow";
import DatePicker from "../ui/DatePicker";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import EmptyState from "../ui/EmptyState";

// Short UI hint for the protected row; the backend keeps the full explanation.
const ORIGINAL_APPOINTMENT_PROTECTED = "Protected — use Correct to fix.";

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
    station: record.station || "",
    leave_without_pay: record.leave_without_pay || "None",
    separation_date: "",
    separation_cause: record.separation_cause || "",
    is_original_appointment: Boolean(Number(record.is_original_appointment)),
  };
}

function normalizeSalary(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const numericValue = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(numericValue) ? numericValue : value;
}

export default function ServiceRecordTable({
  records = [],
  employeeId,
  onUpdated,
  onDeleted,
  onDeletedIds,
  onAdd,
  // Switches the profile to the Suspension Records tab (wired by
  // EmployeeProfile) — offered when a suspension-managed entry is touched.
  onGoToSuspensions,
  // End-of-service details (display model from utils/separationDetails) —
  // rendered as the table's concluding row, never as an appointment.
  separationDetails = null,
  // Full suspension history (GET /suspensions). Each row becomes its own
  // dedicated Service Record row; the page hides the linked mirror row so a
  // suspension is never shown twice or as an appointment.
  suspensionRecords = [],
  // Called after the end-of-service details are changed or removed, so the
  // page can re-read them (the row is not an appointment record).
  onSeparationChanged,
  // Archived/trashed profiles display the ledger only: no add, edit, delete
  // or selection actions.
  readOnly = false,
  suspensionRestricted = false,
  suspensionStart = null,
}) {
  const writeRestricted = readOnly;
  const isRowSuspensionRestricted = (record) =>
    suspensionRestricted &&
    (!suspensionStart ||
      String(record?.date_from ?? "").slice(0, 10) >= String(suspensionStart).slice(0, 10));
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState(null);
  const [dropdowns, setDropdowns] = useState(null);
  const [saving, setSaving] = useState(false);
  // Corrections and voids are auditable actions: each requires a reason, which
  // is stored with the before/after values and the acting account.
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [voidReason, setVoidReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteReason, setBulkDeleteReason] = useState("");
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  // A service-record entry whose row carries an active suspension_id is
  // managed by the Suspension Records tab — Edit/Delete are intercepted and
  // this dialog explains where to change it instead (the backend rejects
  // direct calls with the same rule).
  const [managedTarget, setManagedTarget] = useState(null);
  // End-of-service row: its own selection (independent of the appointment
  // selection used for bulk void) and its own remove confirmation.
  const [separationSelected, setSeparationSelected] = useState(false);
  const [separationDeleteOpen, setSeparationDeleteOpen] = useState(false);
  const [removingSeparation, setRemovingSeparation] = useState(false);
  // Sensitive appointment actions (edit / save / void) require the user's
  // Application Lock credentials first. The verified passcode is kept in a ref
  // only until the pending request runs, then cleared.
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();
  const actionPasscodeRef = useRef("");
  const contextMenuRef = useRef(null);

  // Reliable link, not text matching: the backend exposes
  // personnel_suspension.suspension_id on mirrored service-record rows.
  const isSuspensionManaged = (record) => Boolean(Number(record?.suspension_id));
  const isOriginalAppointment = (record) => Number(record?.is_original_appointment) > 0;
  // The promotion write stores the action type on the NEW row; that row has no
  // separation_cause (the cause belongs to the row it closed), so its Date/Cause
  // must read as a promotion instead of the generic empty placeholder.
  const isPromotionRecord = (record) =>
    String(record?.personnel_action_type || "").toUpperCase() === "PROMOTION";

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

  const stationRef = useRef(null);

  const updateField = (field, value) => {
    setEditValues((previous) => ({ ...previous, [field]: value }));
  };

  const startEdit = (record) => {
    if (writeRestricted) return;
    if (isRowSuspensionRestricted(record)) return;
    setEditingId(record.service_record_id);
    setEditValues(getEditValues(record));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues(null);
  };

  const handleContextMenu = (event, record) => {
    event.preventDefault();
    if (writeRestricted) return;
    if (isRowSuspensionRestricted(record)) return;
    setContextMenu({ record, x: event.clientX, y: event.clientY });
  };

  useEffect(() => {
    if (!contextMenu) return undefined;
    const close = () => setContextMenu(null);
    document.addEventListener("click", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  /* Opens the Edit/Delete popup from the three-dots button.
     Clicking the dots again closes it. */

  const openActionMenu = (event, record) => {
    if (writeRestricted) return;
    if (isRowSuspensionRestricted(record)) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenu((previous) =>
      previous
        ? null
        : { record, right: Math.max(8, window.innerWidth - rect.right), y: rect.bottom + 4 }
    );
  };

  // The end-of-service row reuses the same three-dots popup; it carries its
  // own marker so its menu toggles independently of an appointment's.
  const openSeparationActionMenu = (event) => {
    if (readOnly || suspensionRestricted) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenu((previous) =>
      previous?.separation
        ? null
        : { separation: true, right: Math.max(8, window.innerWidth - rect.right), y: rect.bottom + 4 }
    );
  };

  // Dedicated suspension rows reuse the same popup, but only offer the route
  // to the tab that owns edits/deletes for that specific suspension.
  const openSuspensionActionMenu = (event, item) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenu((previous) =>
      previous?.suspension
        ? null
        : { suspension: item, right: Math.max(8, window.innerWidth - rect.right), y: rect.bottom + 4 }
    );
  };

  const handleSuspensionContextMenu = (event, item) => {
    event.preventDefault();
    if (readOnly) return;
    const menuWidth = 240;
    const menuHeight = 60;
    let x = event.clientX;
    let y = event.clientY;
    if (x + menuWidth > window.innerWidth) x = Math.max(8, window.innerWidth - menuWidth - 8);
    if (y + menuHeight > window.innerHeight) y = Math.max(8, window.innerHeight - menuHeight - 8);
    setContextMenu({ suspension: item, x, y });
  };

  useEffect(() => {
    if (!contextMenu || !contextMenuRef.current) return;
    const menu = contextMenuRef.current;
    const { innerWidth, innerHeight } = window;
    const rect = menu.getBoundingClientRect();
    if (contextMenu.x != null) {
      if (rect.right > innerWidth - 8) {
        setContextMenu((previous) => ({ ...previous, x: Math.max(8, innerWidth - rect.width - 8) }));
      }
    } else if (rect.left < 8) {
      setContextMenu((previous) => ({ ...previous, right: innerWidth - rect.width - 8 }));
    }
    if (contextMenu.y + rect.height > innerHeight) {
      setContextMenu((previous) => ({ ...previous, y: innerHeight - rect.height - 8 }));
    }
  }, [contextMenu]);

  // Saving an inline edit first verifies identity, then asks for the correction
  // reason; the API call happens only after both are confirmed.
  const requestSaveEdit = async () => {
    if (readOnly || isRowSuspensionRestricted(records.find((r) => r.service_record_id === editingId))) return;
    if (!editValues) return;
    const passcode = await requireAuth("save your changes to this Service Record");
    if (!passcode) return;
    actionPasscodeRef.current = passcode;
    setCorrectionReason("");
    setCorrectionOpen(true);
  };

  const saveEdit = async () => {
    if (readOnly || isRowSuspensionRestricted(records.find((r) => r.service_record_id === editingId))) return;
    const reason = correctionReason.trim();
    if (reason.length < 5) {
      showError("Enter a correction reason (at least 5 characters).", { key: "service-record" });
      return;
    }
    setSaving(true);
    try {
      await updateServiceRecord(employeeId, editingId, {
        ...editValues,
        // Blank dates are legitimate for legacy records — save as NULL.
        date_from: editValues.date_from || null,
        date_to: editValues.date_to || null,
        salary: normalizeSalary(editValues.salary),
        separation_date: editValues.separation_date || null,
        separation_cause: editValues.separation_cause || null,
        // The flag only ever moves forward: true marks this entry as the
        // Original Appointment; the backend keeps exactly one flag.
        is_original_appointment: editValues.is_original_appointment || false,
        reason,
      }, actionPasscodeRef.current);
      actionPasscodeRef.current = "";
      setCorrectionOpen(false);
      setCorrectionReason("");
      cancelEdit();
      if (onUpdated) onUpdated();
      showSuccess("Service record corrected successfully.", { key: "service-record" });
    } catch (err) {
      // A rejected passcode is not a reason/validation problem: drop it and
      // close the dialog so the next Save asks for identity again.
      if (err?.status === 401 || err?.status === 423) {
        actionPasscodeRef.current = "";
        setCorrectionOpen(false);
        setCorrectionReason("");
      }
      showError(err?.message || "Could not update the Service Record. Please try again.", {
        key: "service-record",
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (readOnly || isRowSuspensionRestricted(deleteTarget)) return;
    if (!deleteTarget) return;
    const reason = voidReason.trim();
    if (reason.length < 5) {
      showError("Enter a reason for voiding this record (at least 5 characters).", {
        key: "service-record",
      });
      return;
    }
    setDeleting(true);
    try {
      await voidServiceRecord(
        employeeId,
        deleteTarget.service_record_id,
        reason,
        actionPasscodeRef.current,
      );
      actionPasscodeRef.current = "";
      const voidedId = deleteTarget.service_record_id;
      setDeleteTarget(null);
      setVoidReason("");
      setSelectedIds((previous) => previous.filter((id) => id !== voidedId));
      if (onDeleted) {
        onDeleted(voidedId);
      } else if (onUpdated) {
        onUpdated();
      }
      showSuccess("Service record voided successfully.", { key: "service-record" });
    } catch (err) {
      if (err?.status === 401 || err?.status === 423) {
        actionPasscodeRef.current = "";
        setDeleteTarget(null);
        setVoidReason("");
      }
      showError(err?.message || "Could not void the Service Record. Please try again.", {
        key: "service-record",
      });
    } finally {
      setDeleting(false);
    }
  };

  // ── BULK DELETE ───────────────────────────────────────────────────────
  const toggleSelected = (serviceRecordId) => {
    if (writeRestricted) return;
    const record = records.find((r) => r.service_record_id === serviceRecordId);
    if (record && isRowSuspensionRestricted(record)) return;
    setSelectedIds((previous) => (
      previous.includes(serviceRecordId)
        ? previous.filter((id) => id !== serviceRecordId)
        : [...previous, serviceRecordId]
    ));
  };

  const toggleSelectAll = () => {
    if (writeRestricted) return;
    const deletableIds = records
      .filter(isDeletableRecord)
      .filter((record) => !isRowSuspensionRestricted(record))
      .map((record) => record.service_record_id);
    const allSelected = deletableIds.length > 0 && deletableIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : deletableIds);
  };

  // ── END-OF-SERVICE ROW ────────────────────────────────────────────────
  // Removing the details touches only the employee's final separation
  // information — the appointment records stay untouched.
  const confirmRemoveSeparation = async () => {
    if (readOnly || suspensionRestricted) return;
    setRemovingSeparation(true);
    try {
      await removeServiceRecordSeparation(employeeId, actionPasscodeRef.current);
      setSeparationDeleteOpen(false);
      setSeparationSelected(false);
      onSeparationChanged?.();
    } catch (err) {
      setSeparationDeleteOpen(false);
      showError(err.message, { key: "service-record" });
    } finally {
      actionPasscodeRef.current = "";
      setRemovingSeparation(false);
    }
  };

  const confirmBulkDelete = async () => {
    if (readOnly) return;
    if (selectedIds.length === 0) return;
    const reason = bulkDeleteReason.trim();
    if (reason.length < 5) {
      showError("Enter a reason for voiding the selected records (at least 5 characters).", {
        key: "service-record",
      });
      return;
    }
    setBulkDeleting(true);
    let lastError = null;
    const deletedIds = [];
    try {
      // Sequential on purpose: the backend re-evaluates each record's dates
      // against the current history before reconciling employment links.
      for (const id of selectedIds) {
        try {
          await voidServiceRecord(employeeId, id, reason, actionPasscodeRef.current);
          deletedIds.push(id);
        } catch (err) {
          lastError = err;
          // A rejected passcode will reject every remaining request too;
          // stop instead of burning attempts against the shared lockout.
          if (err?.status === 401 || err?.status === 423) break;
        }
      }
    } finally {
      actionPasscodeRef.current = "";
      setBulkDeleting(false);
      setBulkDeleteOpen(false);
      setBulkDeleteReason("");
      setSelectedIds((previous) => previous.filter((id) => !deletedIds.includes(id)));
      if (deletedIds.length > 0 && onDeletedIds) {
        onDeletedIds(deletedIds);
      } else if (deletedIds.length > 0 && onUpdated) {
        onUpdated();
      }
      if (lastError && deletedIds.length > 0) {
        showWarning(
          `${deletedIds.length} of ${selectedIds.length} Service Records voided; ${selectedIds.length - deletedIds.length} could not be voided.`,
          { key: "service-record" },
        );
      } else if (lastError) {
        showError("Could not void the selected Service Records. Please try again.", {
          key: "service-record",
        });
      } else if (deletedIds.length > 0) {
        showSuccess(
          `${deletedIds.length} ${deletedIds.length === 1 ? "Service Record" : "Service Records"} voided successfully.`,
          { key: "service-record" },
        );
      }
    }
  };

  useEffect(() => {
    if (!suspensionRestricted) return;
    actionPasscodeRef.current = "";
    finishAuth(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close write flows when suspension becomes active
    setEditingId(null);
    setEditValues(null);
    setCorrectionOpen(false);
    setCorrectionReason("");
    setDeleteTarget(null);
    setVoidReason("");
    setSelectedIds([]);
    setBulkDeleteOpen(false);
    setBulkDeleteReason("");
    setContextMenu((previous) =>
      previous?.suspension ? previous : null
    );
    setSeparationSelected(false);
    setSeparationDeleteOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close the pending prompt only when suspension state changes
  }, [suspensionRestricted]);

  // Empty cells (blank, null, undefined, whitespace) use the shared "Not
  // Specified" placeholder, consistent with the rest of the app (profile
  // pages). Display-only: nothing here is ever saved back.
  const renderValue = (value) => (
    value && String(value).trim() ? value : <NotSpecified>Not Specified</NotSpecified>
  );

  const formatDate = (value) => formatDisplayDate(value) || <NotSpecified>Not Specified</NotSpecified>;

  const recordTime = (value) => {
    if (!value) return 0;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  };

  // "Present" marks only the employee's current open record — the open row
  // with the latest start date (ties broken by newest id, matching the
  // backend's notion of "latest"). Older legacy rows with a blank end date
  // show "Not specified" instead, since their end date is simply unknown.
  const latestOpenRecordId = (() => {
    const openRecords = records.filter((record) => !record.date_to);
    if (openRecords.length === 0) return null;
    return openRecords.reduce((latest, record) => {
      const latestKey = [recordTime(latest.date_from), Number(latest.service_record_id) || 0];
      const recordKey = [recordTime(record.date_from), Number(record.service_record_id) || 0];
      return recordKey[0] > latestKey[0] ||
        (recordKey[0] === latestKey[0] && recordKey[1] > latestKey[1]) ? record : latest;
    }).service_record_id;
  })();

  const formatDateTo = (record) => {
    if (record.date_to) return formatDate(record.date_to);
    return record.service_record_id === latestOpenRecordId
      ? "Present"
      : <NotSpecified>Not Specified</NotSpecified>;
  };

  // The flagged Original Appointment is always protected, even when it is the
  // only row. Legacy profiles with no flag keep the earliest-row fallback while
  // other rows remain — the backend enforces the same rules.
  const findProtectedRecordId = () => {
    const flagged = records.find(isOriginalAppointment);
    if (flagged) return flagged.service_record_id;
    if (records.length <= 1) return null;
    const sorted = [...records].sort((a, b) => {
      const byDate = recordTime(a.date_from) - recordTime(b.date_from);
      if (byDate !== 0) return byDate;
      return (Number(a.service_record_id) || 0) - (Number(b.service_record_id) || 0);
    });
    return sorted[0]?.service_record_id ?? null;
  };
  const protectedRecordId = findProtectedRecordId();

  // Multi-select / bulk delete may only touch rows this table owns: not the
  // protected OA row and not an entry managed by an active suspension (the
  // Suspension Records tab owns those, and the backend rejects them too).
  const isDeletableRecord = (record) =>
    record.service_record_id !== protectedRecordId &&
    !isSuspensionManaged(record);

  const formatSeparationDisplay = (record) => {
    // A flagged Original Appointment shows as the remark in the Separation
    // column, mirroring how the handwritten form annotates that column.
    if (Number(record.is_original_appointment)) {
      return (
        <span className="service-oa-remark" title="Original Appointment">
          <Flag size={11} fill="currentColor" />
          Original Appointment
        </span>
      );
    }
    const cause = String(record.separation_cause || "").trim();
    if (
      cause.toLowerCase() === "promotion" ||
      (!record.date_to && isPromotionRecord(record))
    ) {
      const effectiveDate = formatDisplayDate(record.date_from);
      return (
        <span
          className="service-promotion-remark"
          title={effectiveDate ? `Promotion effective ${effectiveDate}` : "Promotion"}
        >
          <TrendingUp size={12} fill="currentColor" />
          Promotion
        </span>
      );
    }
    return renderValue(cause);
  };

  const formatSalary = (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return <NotSpecified>Not Specified</NotSpecified>;
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    return (
      <span className="service-salary-display">
        <span>{`₱${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</span>
        <span className="service-salary-period">PA</span>
      </span>
    );
  };

  // Suspensions stay in ledger order (oldest first) even though the API
  // returns history newest first. They are merged into the appointment list by
  // start date, so a record added after a suspension lands below its row.
  // Every suspension is kept — Pending, Active, Served and Lifted — because
  // the Service Record is the employee's permanent history, not a list of
  // current events only. Undated rows go last.
  const suspensionRows = suspensionRecords
    .sort((a, b) => {
      const fromA = getSuspensionStart(a) || "";
      const fromB = getSuspensionStart(b) || "";
      if (fromA !== fromB) return fromA < fromB ? -1 : 1;
      return (Number(a?.suspension_id) || 0) - (Number(b?.suspension_id) || 0);
    });

  const renderSuspensionRow = (item, index, number) => {
    const start = getSuspensionStart(item);
    const end = getSuspensionEnd(item);
    const cause = String(
      item?.remarks || item?.cause_text || item?.designation_text || "",
    ).trim();
    const duration =
      item?.leave_without_pay || formatSuspensionDuration(start, end);
    const remarks = cause || "No remarks recorded.";
    const rowKey = item?.suspension_id
      ? `suspension-${item.suspension_id}`
      : `service-record-${item?.service_record_id || `${start}-${index}`}`;

    const periodStart = start ? formatDisplayDate(start) : "No start date recorded";
    const periodEnd = end ? formatDisplayDate(end) : "No end date recorded";

    return (
      <tr
        key={rowKey}
        className={`service-suspension-row ${getSuspensionStatus(item) === "Active" ? "service-suspension-row--active" : ""}`}
        aria-label={`Suspension record ${number}`}
        onContextMenu={(event) => handleSuspensionContextMenu(event, item)}
      >
        {/* First column — the row number on the table's own surface, placed
            exactly where the appointment rows' numbers sit. */}
        <td className="service-select-cell service-suspension-select">
          <div className="service-select-wrap">
            <span className="service-row-number">{number}</span>
          </div>
        </td>

        {/* Middle section — one merged cell (8 of the 10 columns) holding the
            suspension's two information lines, so its dates, details, remarks
            and status never land in the appointment, salary, station or
            separation columns. */}
        <td colSpan={8} className="service-suspension-cell">
          <div className="service-suspension-record">
            {/* One line — the label, the period, the duration, and the
                remarks. Each section gets its own centered grid track, so the
                duration never reads as part of the period text. */}
            <div className="service-suspension-line service-suspension-line-main">
              <span className="service-suspension-title">
                <ShieldOff size={13} />
                SUSPENDED
              </span>

              <span className="service-suspension-period">
                <span>{`${periodStart} – ${periodEnd}`}</span>
              </span>

              {duration ? (
                <span className="service-suspension-duration">{duration}</span>
              ) : null}

              <span className="service-suspension-remarks" title={remarks}>
                <span className="service-suspension-note-label">Remarks:</span>{" "}
                {remarks}
              </span>
            </div>
          </div>
        </td>

        {/* Last column — the white action cell, holding only the same
            three-dots menu the appointment rows use (dropdown unchanged). */}
        <td className="service-record-actions service-suspension-actions">
          {readOnly ? null : (
            <div className="service-row-actions">
              <button
                type="button"
                className="service-action-menu"
                onClick={(event) => openSuspensionActionMenu(event, item)}
                title="Suspension record actions"
                aria-label="Suspension record actions"
                aria-haspopup="menu"
                aria-expanded={Boolean(
                  contextMenu && contextMenu.suspension === item,
                )}
              >
                <Ellipsis size={16} />
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  // Count suspensions already due at each appointment's From date. Backend
  // records are date-ordered, so the delta between consecutive counts is the
  // batch to insert before that appointment; the rest stay at the end.
  const suspensionStarts = suspensionRows.map(
    (item) => getSuspensionStart(item) || "9999-12-31",
  );
  const suspensionCountsBeforeRecords = records.map((record) => {
    const recordStart = toDateValue(record.date_from) || "9999-12-31";
    return suspensionStarts.filter((start) => start <= recordStart).length;
  });
  const trailingSuspensionCount = records.length
    ? suspensionCountsBeforeRecords[records.length - 1]
    : 0;

  return (
    <>
      <div className="service-table-wrapper">
        {!readOnly && selectedIds.length > 0 && (
          <div className="service-bulk-bar">
            <span className="service-bulk-count">
              {selectedIds.length} selected
            </span>
            <div className="service-bulk-actions">
              <button
                type="button"
                className="service-bulk-clear"
                onClick={() => {
                  setSelectedIds([]);
                  setSeparationSelected(false);
                }}
              >
                Clear selection
              </button>
              <button
                type="button"
                className="service-bulk-delete"
                onClick={async () => {
                  const passcode = await requireAuth(
                    "void the selected Service Records",
                  );
                  if (!passcode) return;
                  actionPasscodeRef.current = passcode;
                  setBulkDeleteReason("");
                  setBulkDeleteOpen(true);
                }}
              >
                <Trash2 size={15} />
                Void Selected
              </button>
            </div>
          </div>
        )}

        <table className="service-table">
          <colgroup>
            <col className="service-col-select" />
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
              <th rowSpan="2" className="service-col-select">
                <span className="service-checkbox-wrap">
                  <input
                    type="checkbox"
                    className="service-row-checkbox"
                    checked={
                      records.length > 1 &&
                      records.filter(isDeletableRecord).every((r) =>
                        selectedIds.includes(r.service_record_id),
                      ) &&
                      records.some(isDeletableRecord)
                    }
                    onChange={toggleSelectAll}
                    disabled={writeRestricted || records.length <= 1}
                    title={
                      records.length <= 1
                        ? "Nothing to multi-select"
                        : "Select all deletable records"
                    }
                    aria-label="Select all service records"
                  />

                  {records.length > 1 &&
                    records.filter(isDeletableRecord).every((r) =>
                      selectedIds.includes(r.service_record_id),
                    ) &&
                    records.some(isDeletableRecord) && <CheckboxCheckIcon />}
                </span>
              </th>
              <th colSpan="2">
                SERVICES
                <br />
                <br />
                <span className="table-subtitle">(Inclusive Dates)</span>
              </th>
              <th colSpan="3">RECORD OF APPOINTMENT</th>
              <th>OFFICE ENTITY/DIVISION</th>
              <th>L/V ABS</th>
              <th>SEPARATION</th>
              <th
                rowSpan="2"
                className="service-actions-header"
                aria-label="Row actions"
              />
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
            {records.map((record, recordIndex) => {
              const isEditing = editingId === record.service_record_id;
              const originalAppointment = isOriginalAppointment(record);
              const isProtected =
                record.service_record_id === protectedRecordId;
              const isManaged = isSuspensionManaged(record);
              const statusOptions = (dropdowns?.employmentStatuses || []).map(
                (s) => ({
                  value: s.employment_status_id,
                  label: s.employment_status_name,
                }),
              );

              // Emit suspensions whose From date is not after this record's
              // From date, so later appointments appear below the suspension.
              const dueCount = suspensionCountsBeforeRecords[recordIndex];
              const previousCount =
                recordIndex === 0
                  ? 0
                  : Math.min(suspensionCountsBeforeRecords[recordIndex - 1], dueCount);
              const insertedSuspensions = suspensionRows
                .slice(previousCount, dueCount)
                .map((item, offset) =>
                  renderSuspensionRow(
                    item,
                    previousCount + offset,
                    recordIndex + previousCount + offset + 1,
                  ),
                );
              const recordNumber = recordIndex + dueCount + 1;

              return [
                ...insertedSuspensions,
                <tr
                  key={record.service_record_id}
                  className={isEditing ? "service-record-editing" : undefined}
                  onContextMenu={(event) => handleContextMenu(event, record)}
                >
                  {isEditing ? (
                    <>
                      <td className="service-select-cell">
                        <span className="service-row-number">
                          {recordNumber}
                        </span>
                      </td>
                      <td>
                        <DatePicker
                          type="date"
                          value={editValues.date_from}
                          onChange={(event) =>
                            updateField("date_from", event.target.value)
                          }
                          placeholder="Date From"
                          serviceRecordDate
                        />
                      </td>
                      <td>
                        <DatePicker
                          type="date"
                          value={editValues.date_to}
                          onChange={(event) =>
                            updateField("date_to", event.target.value)
                          }
                          placeholder="Date To"
                          serviceRecordDate
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={editValues.designation}
                          onChange={(event) =>
                            updateField("designation", event.target.value)
                          }
                          placeholder="Not Specified"
                        />
                      </td>
                      <td>
                        <ServiceComboField
                          value={editValues.employment_status_id}
                          options={statusOptions}
                          onSelect={(v) =>
                            updateField("employment_status_id", v)
                          }
                          ariaLabel="Employment status"
                          placeholder="Not Specified"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={editValues.salary}
                          onChange={(event) =>
                            updateField("salary", event.target.value)
                          }
                          placeholder="Not Specified"
                        />
                      </td>
                      <td>
                        <input
                          ref={stationRef}
                          type="text"
                          value={editValues.station}
                          onChange={(event) =>
                            updateField("station", event.target.value)
                          }
                          onPaste={(event) => {
                            /*
                             * Ensure Ctrl+V always inserts the pasted text into
                             * the Station field.  A plain controlled <input> can
                             * drop the clipboard content in some browsers when
                             * React re-renders before the DOM update is flushed,
                             * so we handle the paste manually: grab the plain-text
                             * clipboard data, strip any tab/newline formatting (this
                             * is a single-line field), and write it straight into
                             * state.
                             */
                            const pasted =
                              event.clipboardData?.getData("text/plain") || "";
                            if (!pasted) return;
                            event.preventDefault();
                            const clean =
                              pasted.replace(/[\t\n\r]+/g, " ").trim();
                            updateField("station", clean);
                            setTimeout(() => {
                              stationRef.current?.focus();
                              const len = clean.length;
                              stationRef.current?.setSelectionRange(len, len);
                            }, 0);
                          }}
                          aria-label="Station / Place of Assignment"
                          placeholder="Not Specified"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={editValues.leave_without_pay}
                          onChange={(event) =>
                            updateField("leave_without_pay", event.target.value)
                          }
                          placeholder="Not Specified"
                        />
                      </td>
                      <td className="service-separation-edit-cell">
                        <input
                          type="text"
                          value={editValues.separation_cause}
                          onChange={(event) =>
                            updateField("separation_cause", event.target.value)
                          }
                          placeholder="Cause"
                        />
                        <label className="service-oa-flag">
                          <button
                            type="button"
                            className={`service-oa-icon${editValues.is_original_appointment ? " service-oa-icon-active" : ""}`}
                            onClick={() => {
                              // Once flagged, the flag can only move to another
                              // record — it cannot be cleared here.
                              if (!editValues.is_original_appointment)
                                updateField("is_original_appointment", true);
                            }}
                            title={
                              editValues.is_original_appointment
                                ? "Original Appointment — moves by marking another record"
                                : "Mark as Original Appointment"
                            }
                            aria-pressed={Boolean(
                              editValues.is_original_appointment,
                            )}
                            aria-label="Original Appointment"
                          >
                            <Flag
                              size={13}
                              fill={
                                editValues.is_original_appointment
                                  ? "currentColor"
                                  : "none"
                              }
                            />
                          </button>
                          Original Appointment
                        </label>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="service-select-cell">
                        <div className="service-select-wrap">
                          <span className="service-checkbox-wrap">
                            <input
                              type="checkbox"
                              className="service-row-checkbox"
                              checked={selectedIds.includes(
                                record.service_record_id,
                              )}
                              onChange={() =>
                                toggleSelected(record.service_record_id)
                              }
                              disabled={writeRestricted || isProtected || isManaged || isRowSuspensionRestricted(record)}
                              title={
                                isManaged
                                  ? "Managed by Suspension Records"
                                  : isProtected
                                    ? originalAppointment
                                      ? ORIGINAL_APPOINTMENT_PROTECTED
                                      : "This is the earliest record of a legacy profile with no flagged Original Appointment."
                                    : "Select for bulk void"
                              }
                              aria-label={`Select service record ${record.service_record_id}`}
                            />

                            {selectedIds.includes(
                              record.service_record_id,
                            ) && <CheckboxCheckIcon />}
                          </span>
                          <span className="service-row-number">
                            {recordNumber}
                          </span>
                        </div>
                      </td>
                      <td>{formatDate(record.date_from)}</td>
                      <td>{formatDateTo(record)}</td>
                      <td>{renderValue(record.designation)}</td>
                      <td>{renderValue(record.status)}</td>
                      <td>{formatSalary(record.salary)}</td>
                      <td>{renderValue(record.station)}</td>
                      <td>{renderValue(record.leave_without_pay)}</td>
                      <td>{formatSeparationDisplay(record)}</td>
                    </>
                  )}
                  <td className="service-record-actions">
                    {readOnly ? null : isEditing ? (
                      <div className="service-record-edit-actions">
                        <button
                          type="button"
                          className={`service-action-save${isRowSuspensionRestricted(records.find((r) => r.service_record_id === editingId)) ? " suspension-action-disabled" : ""}`}
                          onClick={requestSaveEdit}
                          disabled={saving || (readOnly || isRowSuspensionRestricted(records.find((r) => r.service_record_id === editingId)))}
                          title={isRowSuspensionRestricted(records.find((r) => r.service_record_id === editingId))
                            ? "Action unavailable: This employee is currently under suspension."
                            : "Save changes"}
                          aria-label="Save changes"
                        >
                          <Check size={16} />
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
                        {isManaged && (
                          <span
                            className="service-lock-badge"
                            title="This entry is managed by Suspension Records"
                          >
                            <Lock size={13} />
                          </span>
                        )}
                        {originalAppointment && (
                          <span
                            className="service-lock-badge service-oa-protected"
                            title={ORIGINAL_APPOINTMENT_PROTECTED}
                            aria-label="Protected Original Appointment"
                          >
                            <Lock size={13} />
                          </span>
                        )}
                        <span
                          className={suspensionRestricted && !isManaged
                            ? "suspension-disabled-action-wrapper"
                            : undefined}
                          title={suspensionRestricted && !isManaged
                            ? "Action unavailable: This employee is currently under suspension."
                            : undefined}
                        >
                          <button
                            type="button"
                            className={`service-action-menu${isRowSuspensionRestricted(record) && !isManaged ? " suspension-action-disabled" : ""}`}
                            onClick={(event) => openActionMenu(event, record)}
                                                        title={isRowSuspensionRestricted(record) && !isManaged
                            ? "Action unavailable: This employee is currently under suspension."
                            : "Record actions"}
                            aria-label="Record actions"
                            aria-haspopup="menu"
                            aria-expanded={Boolean(
                              contextMenu && contextMenu.record === record,
                            )}
                            disabled={isRowSuspensionRestricted(record) && !isManaged}
                          >
                            <Ellipsis size={16} />
                          </button>
                        </span>
                      </div>
                    )}
                  </td>
                </tr>,
              ];
            })}

            {/* Suspensions without a later appointment stay at the end of the
                ledger, still before the concluding separation row. */}
            {suspensionRows.slice(trailingSuspensionCount).map((item, offset) =>
              renderSuspensionRow(
                item,
                trailingSuspensionCount + offset,
                records.length + trailingSuspensionCount + offset + 1,
              ),
            )}

            {/* End-of-service information: the concluding entry of the
                Service Record. It is a table row (not an appointment) and
                never counts, sorts or selects like one. */}
            {separationDetails?.show ? (
              <tr className="service-end-of-service-row">
                <td className="service-select-cell">
                  <div className="service-select-wrap">
                    <span className="service-checkbox-wrap">
                      <input
                        type="checkbox"
                        className="service-row-checkbox"
                        checked={separationSelected}
                        onChange={() =>
                          setSeparationSelected((previous) => !previous)
                        }
                        disabled={writeRestricted}
                        title="Select the end-of-service information"
                        aria-label="Select end-of-service information"
                      />

                      {separationSelected && <CheckboxCheckIcon />}
                    </span>
                  </div>
                </td>

                <td colSpan={8} className="service-end-of-service-cell">
                  <div className="service-end-of-service">
                    <div className="service-end-of-service-title">
                      END-OF-SERVICE INFORMATION
                    </div>

                    <div className="service-end-of-service-fields">
                      {separationDetails.date ? (
                        <div className="service-end-of-service-field">
                          <span className="service-end-of-service-label">
                            Separation Date
                          </span>
                          <span className="service-end-of-service-value">
                            {formatDisplayDate(separationDetails.date)}
                          </span>
                        </div>
                      ) : null}

                      {separationDetails.reason ? (
                        <div className="service-end-of-service-field">
                          <span className="service-end-of-service-value">
                            {separationDetails.reason}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </td>

                <td className="service-record-actions">
                  {readOnly ? null : (
                    <div className="service-row-actions">
                      <span
                        className={suspensionRestricted ? "suspension-disabled-action-wrapper" : undefined}
                        title={suspensionRestricted
                          ? "Action unavailable: This employee is currently under suspension."
                          : undefined}
                      >
                        <button
                          type="button"
                          className={`service-action-menu${suspensionRestricted ? " suspension-action-disabled" : ""}`}
                          onClick={openSeparationActionMenu}
                          title={suspensionRestricted
                            ? "Action unavailable: This employee is currently under suspension."
                            : "End-of-service actions"}
                          aria-label="End-of-service actions"
                          aria-haspopup="menu"
                          aria-expanded={Boolean(
                            contextMenu && contextMenu.separation,
                          )}
                          disabled={writeRestricted}
                        >
                          <Ellipsis size={16} />
                        </button>
                      </span>
                    </div>
                  )}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        {records.length === 0 && (
          <EmptyState
            icon={ScrollText}
            title="No service record available."
            compact
          />
        )}

        {contextMenu && createPortal(
          <div
            ref={contextMenuRef}
            className="employee-context-menu"
            style={{
              position: "fixed",
              ...(contextMenu.x != null
                ? { left: contextMenu.x }
                : { right: contextMenu.right }),
              top: contextMenu.y,
            }}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            {contextMenu.suspension ? (
              <button
                type="button"
                onClick={() => {
                  setManagedTarget(contextMenu.suspension);
                  setContextMenu(null);
                }}
              >
                <span className="context-menu-icon">
                  <Lock size={15} />
                </span>
                <span>Manage in Suspension Records</span>
              </button>
            ) : contextMenu.separation ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onAdd?.();
                  }}
                >
                  <span className="context-menu-icon">
                    <Pencil size={15} />
                  </span>
                  <span>Edit</span>
                </button>
                <div className="context-menu-divider" />
                <button
                  type="button"
                  className="context-delete"
                  onClick={async () => {
                    setContextMenu(null);
                    const passcode = await requireAuth(
                      "remove the end-of-service information",
                    );
                    if (!passcode) return;
                    actionPasscodeRef.current = passcode;
                    setSeparationDeleteOpen(true);
                  }}
                >
                  <span className="context-menu-icon">
                    <Trash2 size={15} />
                  </span>
                  <span>Delete</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const record = contextMenu.record;
                    setContextMenu(null);
                    if (isSuspensionManaged(record)) {
                      setManagedTarget(record);
                      return;
                    }
                    const passcode = await requireAuth("edit this Service Record");
                    if (!passcode) return;
                    startEdit(record);
                  }}
                >
                  <span className="context-menu-icon">
                    {isOriginalAppointment(contextMenu.record)
                      ? <Lock size={15} />
                      : <Pencil size={15} />}
                  </span>
                  <span>{isOriginalAppointment(contextMenu.record) ? "Correct" : "Edit"}</span>
                </button>
                <div className="context-menu-divider" />
                <button
                  type="button"
                  className="context-delete"
                  disabled={
                    contextMenu.record.service_record_id === protectedRecordId
                  }
                  title={
                    isOriginalAppointment(contextMenu.record)
                      ? ORIGINAL_APPOINTMENT_PROTECTED
                      : undefined
                  }
                  onClick={async () => {
                    const record = contextMenu.record;
                    setContextMenu(null);
                    if (isSuspensionManaged(record)) {
                      setManagedTarget(record);
                      return;
                    }
                    const passcode = await requireAuth("void this Service Record");
                    if (!passcode) return;
                    actionPasscodeRef.current = passcode;
                    setDeleteTarget(record);
                  }}
                >
                  <span className="context-menu-icon">
                    <Trash2 size={15} />
                  </span>
                  <span>Void</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
      </div>

      <ServiceRecordAuthDialog
        open={Boolean(authPrompt) && !writeRestricted}
        action={authPrompt?.action}
        onVerified={finishAuth}
        onCancel={() => finishAuth(null)}
      />

      <ConfirmDialog
        open={separationDeleteOpen && !writeRestricted}
        title="Remove the end-of-service information?"
        message="This removes the employee's final separation details (date and reason). The appointment records are not affected."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={removingSeparation}
        onConfirm={confirmRemoveSeparation}
        onCancel={() => {
          actionPasscodeRef.current = "";
          setSeparationDeleteOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget) && !writeRestricted}
        title="Void this service record?"
        message="The entry is marked void instead of being deleted. It leaves the active service history but stays in the audit trail with the reason below."
        confirmLabel="Void"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          actionPasscodeRef.current = "";
          setDeleteTarget(null);
          setVoidReason("");
        }}
      >
        <label className="confirm-field">
          <span>
            Reason for voiding <em>(required)</em>
          </span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="e.g. Duplicate entry, encoded by mistake"
            value={voidReason}
            onChange={(event) => setVoidReason(event.target.value)}
            autoFocus
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={correctionOpen && !writeRestricted}
        title="Save this correction?"
        message={
          isOriginalAppointment(records.find((r) => r.service_record_id === editingId))
            ? "This is the employee's Original Appointment. It cannot be voided or deleted; a correction keeps the audit trail and recalculates the current employment profile."
            : "Employment changes, promotions and renewals belong in a new service record. Use this edit only to correct a mistake; the before/after values, your account, the time and the reason are recorded."
        }
        confirmLabel="Save Correction"
        cancelLabel="Cancel"
        icon={Pencil}
        danger={false}
        busy={saving}
        onConfirm={saveEdit}
        onCancel={() => {
          actionPasscodeRef.current = "";
          setCorrectionOpen(false);
          setCorrectionReason("");
        }}
      >
        <label className="confirm-field">
          <span>
            Correction reason <em>(required)</em>
          </span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="e.g. Wrong salary encoded; corrected from the appointment paper"
            value={correctionReason}
            onChange={(event) => setCorrectionReason(event.target.value)}
            autoFocus
          />
        </label>
      </ConfirmDialog>

      {/* Suspension-mirrored entries are owned by the Suspension Records
          tab. Direct edits/deletes are intercepted here (and rejected by
          the backend with the same rule) — route the user there instead. */}
      <ConfirmDialog
        open={Boolean(managedTarget)}
        title="Suspension Record Managed Separately"
        subject={managedTarget ? String(getSuspensionStart(managedTarget) || "Suspension record") : undefined}
        message="This row is owned by the Suspension Records tab. To modify or remove it, go there and update that suspension only."
        confirmLabel="Go to Suspension Records"
        cancelLabel="Cancel"
        danger={false}
        icon={Lock}
        onConfirm={() => {
          setManagedTarget(null);
          if (onGoToSuspensions) onGoToSuspensions();
        }}
        onCancel={() => setManagedTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen && !writeRestricted}
        title={`Void ${selectedIds.length} service record${selectedIds.length === 1 ? "" : "s"}?`}
        message="The selected entries are marked void instead of being deleted. They leave the active service history but stay in the audit trail with the reason below."
        confirmLabel="Void Selected"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={bulkDeleting}
        onConfirm={confirmBulkDelete}
        onCancel={() => {
          actionPasscodeRef.current = "";
          setBulkDeleteOpen(false);
          setBulkDeleteReason("");
        }}
      >
        <label className="confirm-field">
          <span>
            Reason for voiding <em>(required)</em>
          </span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="e.g. Duplicate entries created by an import"
            value={bulkDeleteReason}
            onChange={(event) => setBulkDeleteReason(event.target.value)}
            autoFocus
          />
        </label>
      </ConfirmDialog>
    </>
  );
}