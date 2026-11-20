import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  ChevronRight,
  History,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import DatePicker from "../components/DatePicker";
import EmptyState from "../components/EmptyState";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import {
  createManualHolder,
  deleteManualHolder,
  getPositionHistoryDetail,
  updateManualHolder,
} from "../api/positionHistoryApi";
import { showError, showSuccess } from "../utils/toast";
import { useAutoRefresh } from "../utils/useAutoRefresh";
import { formatDisplayDate } from "../utils/date";

import "../styles/pages/PositionHistory.css";

const HISTORY_STORAGE_KEY = "positionHistory:listUrl";

function holderDateLabel(value) {
  return value ? formatDisplayDate(value) : "Not recorded";
}

function HolderBadge({ holder }) {
  if (holder.isCurrent) {
    return <span className="ph-holder-label ph-holder-label-current">Current Holder</span>;
  }
  if (holder.source === "manual") {
    return <span className="ph-holder-label ph-holder-label-manual">Manual Record</span>;
  }
  if (holder.confidence === "confirmed") {
    return <span className="ph-holder-label ph-holder-label-previous">Previous Holder</span>;
  }
  return <span className="ph-holder-label ph-holder-label-potential">Potential Holder</span>;
}

function HolderCard({ holder, returnTo, onEdit, onDelete }) {
  const isManual = holder.source === "manual";

  return (
    <article
      className={`ph-holder-card ph-detail-card${holder.isCurrent ? " is-current" : ""}${
        isManual ? " ph-holder-manual" : ""
      }`}
    >
      <div className="ph-holder-head">
        <div className="ph-holder-name-wrap">
          <span className="ph-holder-name">{holder.employeeName || "Unnamed employee"}</span>
        </div>

        <div className="ph-holder-tags">
          <HolderBadge holder={holder} />
          {holder.archived && (
            <span className="ph-meta-badge" title="This employee record is archived.">
              Archived record
            </span>
          )}
        </div>
      </div>

      <div className="ph-card-sections">
        <section className="ph-card-section">
          <h3 className="ph-card-section-title">Appointment Information</h3>
          <dl className="ph-card-fields">
            <div className="ph-field">
              <dt>Position Title</dt>
              <dd>{holder.designation || <span className="ph-missing">Not recorded</span>}</dd>
            </div>
            <div className="ph-field">
              <dt>Employment Status</dt>
              <dd>
                {holder.employmentStatus || <span className="ph-missing">Not recorded</span>}
              </dd>
            </div>
          </dl>
        </section>

        <section className="ph-card-section">
          <h3 className="ph-card-section-title">Service Information</h3>
          <dl className="ph-card-fields">
            <div className="ph-field">
              <dt>{holder.isCurrent ? "Assigned" : "From"}</dt>
              <dd>{holderDateLabel(holder.inclusiveFrom)}</dd>
            </div>
            <div className="ph-field">
              <dt>To</dt>
              <dd>
                {holder.isCurrent
                  ? "Present"
                  : holder.inclusiveTo
                    ? formatDisplayDate(holder.inclusiveTo)
                    : <span className="ph-missing">Not recorded</span>}
              </dd>
            </div>
            {!holder.isCurrent && (
              <div className="ph-field">
                <dt>Separation</dt>
                <dd>
                  {holder.separationDate ? (
                    formatDisplayDate(holder.separationDate)
                  ) : (
                    <span className="ph-missing">Date not recorded</span>
                  )}
                  {holder.separationCause && (
                    <span className="ph-field-sub">{holder.separationCause}</span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {holder.periods?.length > 1 && (
        <details className="ph-periods">
          <summary>
            All recorded periods for this position ({holder.periods.length})
          </summary>
          <ul>
            {holder.periods.map((period, index) => (
              <li key={`${period.from || "unknown"}-${index}`}>
                <span>
                  {period.from ? formatDisplayDate(period.from) : "Date not recorded"} —{" "}
                  {period.to ? formatDisplayDate(period.to) : "Present"}
                  {period.endIsInferred && <em className="ph-inferred">inferred</em>}
                </span>
                <span className="ph-period-meta">
                  {[period.designation, period.employmentStatus]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {isManual && holder.remarks && (
        <p className="ph-holder-remarks">{holder.remarks}</p>
      )}

      <p className="ph-holder-basis">{holder.matchBasis}</p>

      <div className="ph-holder-actions">
        {holder.personnelId ? (
          <Link
            className="ph-text-link"
            to={`/employee/${holder.personnelId}`}
            state={{ tab: "history", returnTo }}
          >
            View Service Records
            <ChevronRight size={13} aria-hidden="true" />
          </Link>
        ) : (
          <span className="ph-holder-basis">
            No employee record — entered as a historical position holder.
          </span>
        )}
        {isManual && (
          <span className="ph-manual-actions">
            <button type="button" className="ph-order-btn" onClick={() => onEdit?.(holder)}>
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              className="ph-order-btn ph-manual-delete"
              onClick={() => onDelete?.(holder)}
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete
            </button>
          </span>
        )}
      </div>
    </article>
  );
}

export default function PositionHistoryDetail() {
  const { plantillaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [order, setOrder] = useState("recent");
  const [form, setForm] = useState(null);
  const [editingManual, setEditingManual] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // The detail URL carries the listing's query string, so a fresh load (or a
  // direct link) can still return to the exact filtered listing.
  const listUrl = useMemo(() => {
    if (location.state?.listUrl) return location.state.listUrl;
    try {
      const stored = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (stored) return stored;
    } catch {
      // Ignore storage failures — the query string below is enough.
    }
    return `/position-history${location.search || ""}`;
  }, [location.state, location.search]);

  const loadDetail = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const result = await getPositionHistoryDetail(plantillaId);
        setData(result);
        if (!silent) setError(null);
      } catch (err) {
        if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [plantillaId],
  );

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useAutoRefresh(() => loadDetail({ silent: true }));

  const openCreateForm = () => {
    const position = data?.position;
    setEditingManual(null);
    setForm({
      holderName: "",
      positionTitle: position?.positionTitle || "",
      plantillaItemNumber: position?.itemNumber || "",
      positionId: "",
      officeAssignment: position?.operatingUnit || "",
      appointmentPeriod: "",
      startDate: "",
      endDate: "",
      remarks: "",
    });
    setFieldErrors({});
  };

  const openEditForm = (holder) => {
    setEditingManual(holder);
    setForm({
      holderName: holder.employeeName || "",
      positionTitle: holder.designation || "",
      plantillaItemNumber: holder.plantillaItemNumber || "",
      positionId: holder.positionId || "",
      officeAssignment: holder.officeAssignment || "",
      appointmentPeriod: holder.appointmentPeriod || "",
      startDate: holder.inclusiveFrom || "",
      endDate: holder.inclusiveTo || "",
      remarks: holder.remarks || "",
    });
    setFieldErrors({});
  };

  const closeForm = () => {
    if (saving) return;
    setForm(null);
    setEditingManual(null);
    setFieldErrors({});
  };

  const updateFormField = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handleFormSave = async () => {
    if (!form || saving) return;
    const nextErrors = {};
    if (!form.holderName.trim()) {
      nextErrors.holderName = "Holder name is required.";
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      nextErrors.endDate = "End date cannot be earlier than the start date.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const payload = Object.fromEntries(
        Object.entries(form).map(([key, value]) => [
          key,
          typeof value === "string" ? value.trim() : value,
        ])
      );
      if (editingManual) {
        await updateManualHolder(plantillaId, editingManual.manualHolderId, payload);
        showSuccess("Previous position holder updated.", { key: "position-history" });
      } else {
        await createManualHolder(plantillaId, payload);
        showSuccess("Previous position holder added.", { key: "position-history" });
      }
      closeFormWhenSaved();
      await loadDetail({ silent: true });
    } catch (err) {
      showError(err?.message || "Could not save the previous position holder.", {
        key: "position-history",
      });
    } finally {
      setSaving(false);
    }
  };

  const closeFormWhenSaved = () => {
    setForm(null);
    setEditingManual(null);
    setFieldErrors({});
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteManualHolder(plantillaId, deleteTarget.manualHolderId);
      showSuccess("Previous position holder removed.", { key: "position-history" });
      setDeleteTarget(null);
      await loadDetail({ silent: true });
    } catch (err) {
      showError(err?.message || "Could not remove the previous position holder.", {
        key: "position-history",
      });
    } finally {
      setDeleting(false);
    }
  };

  const textField = (key, label, required = false, placeholder = "") => (
    <label className="ph-manual-field">
      <span>
        {label}
        {required && <em className="ph-required">*</em>}
      </span>
      <input
        type="text"
        value={form[key] || ""}
        placeholder={placeholder}
        className={fieldErrors[key] ? "ph-manual-input ph-invalid" : "ph-manual-input"}
        onChange={(event) => updateFormField(key, event.target.value)}
      />
      {fieldErrors[key] && <small className="ph-field-error">{fieldErrors[key]}</small>}
    </label>
  );

  const dateField = (key, label) => (
    <label className="ph-manual-field">
      <span>{label}</span>
      <DatePicker
        name={key}
        value={form[key] || ""}
        placeholder={label}
        allowClear
        error={fieldErrors[key]}
        onChange={(event) => updateFormField(key, event.target.value)}
      />
      {fieldErrors[key] && <small className="ph-field-error">{fieldErrors[key]}</small>}
    </label>
  );

  const holders = useMemo(() => data?.holders || [], [data]);

  const orderedHolders = useMemo(() => {
    const copy = [...holders];
    copy.sort((a, b) => {
      const left = a.inclusiveFrom || "";
      const right = b.inclusiveFrom || "";
      if (!left && !right) {
        return String(a.employeeName || "").localeCompare(String(b.employeeName || ""));
      }
      if (!left) return 1;
      if (!right) return -1;
      return order === "recent" ? right.localeCompare(left) : left.localeCompare(right);
    });
    return copy;
  }, [holders, order]);

  const counts = data?.counts || {
    totalHolders: 0,
    currentHolders: 0,
    previousHolders: 0,
    potentialHolders: 0,
  };
  const position = data?.position;
  // One string child: react-helmet-async flattens a single value reliably, while
  // a multi-child <title> (expression + literal text) ends up as an empty tab title.
  const pageTitle = `${
    position ? `${position.positionTitle} — Position History` : "Position History"
  } | DOTr Human Resource Information System`;

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
      </Helmet>

      <div className="ph-page ph-detail-page">
        {loading ? (
          <PageLoader message="Loading position history..." />
        ) : error ? (
          <>
            <button
              type="button"
              className="ph-back"
              onClick={() => navigate(listUrl)}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Back to Position Title History
            </button>
            <LoadStateMessage
              variant="error"
              title="Couldn't load this position history"
              detail={error}
            />
          </>
        ) : position ? (
          <>
            <div className="ph-detail-nav">
              <p className="ph-kicker">
                Position Title History
              </p>

              <button type="button" className="ph-back" onClick={() => navigate(listUrl)}>
                <ArrowLeft size={14} aria-hidden="true" />
                Back to Position Title History
              </button>
            </div>

            <header className="ph-detail-head">
              <div className="ph-detail-title-row">
                <h1 className="ph-title">{position.positionTitle}</h1>
                <span
                  className={`ph-status ph-status-${position.positionStatus.toLowerCase()}`}
                >
                  {position.positionStatus}
                </span>
              </div>

              <div className="ph-detail-sub">
                <span className="ph-detail-item">{position.itemNumber}</span>
                {position.operatingUnit && (
                  <span className="ph-detail-unit">{position.operatingUnit}</span>
                )}
              </div>
            </header>

            <section className="ph-summary" aria-label="Position summary">
              <div className="ph-summary-block">
                <h2 className="ph-summary-title">Position Information</h2>
                <dl className="ph-summary-grid">
                  <div className="ph-summary-cell">
                    <dt>Plantilla Item Number</dt>
                    <dd>{position.itemNumber}</dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Position Title</dt>
                    <dd>{position.positionTitle}</dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Salary Grade</dt>
                    <dd>
                      {position.salaryGrade !== null && position.salaryGrade !== undefined
                        ? position.salaryGrade
                        : <span className="ph-missing">Not recorded</span>}
                    </dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Operating Unit</dt>
                    <dd>
                      {position.operatingUnit || (
                        <span className="ph-missing">Not recorded</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="ph-summary-block ph-summary-occupancy">
                <h2 className="ph-summary-title">Current Occupancy Information</h2>
                <dl
                  className={`ph-summary-grid ${
                    position.currentEmployee ? "" : "ph-summary-grid-2"
                  }`}
                >
                  <div className="ph-summary-cell">
                    <dt>Current Employee</dt>
                    <dd>
                      {position.currentEmployee ? (
                        <Link
                          className="ph-person-link"
                          to={`/employee/${position.currentEmployee.personnelId}`}
                          state={{ returnTo: listUrl }}
                        >
                          {position.currentEmployee.fullName}
                        </Link>
                      ) : (
                        <span className="ph-missing">No current occupant</span>
                      )}
                    </dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Position Status</dt>
                    <dd>{position.positionStatus}</dd>
                  </div>
                  {position.currentEmployee && (
                    <>
                      <div className="ph-summary-cell">
                        <dt>Assignment Status</dt>
                        <dd>{position.assignmentStatus || <span className="ph-missing">Not recorded</span>}</dd>
                      </div>
                      <div className="ph-summary-cell">
                        <dt>Date Assigned to Position</dt>
                        <dd>
                          {position.dateAssigned
                            ? formatDisplayDate(position.dateAssigned)
                            : <span className="ph-missing">Not recorded</span>}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              </div>
            </section>

            <section className="ph-history" aria-labelledby="ph-history-heading">
              <div className="ph-section-head ph-history-head">
                <div className="ph-history-heading">
                  <h2 id="ph-history-heading">Personnel History</h2>
                  <ul className="ph-history-counts">
                    <li>
                      <span className="ph-history-count-value">{counts.totalHolders}</span>
                      <span className="ph-history-count-label">
                        {counts.totalHolders === 1 ? "holder" : "holders"}
                      </span>
                    </li>
                    <li>
                      <span className="ph-history-count-value">{counts.currentHolders}</span>
                      <span className="ph-history-count-label">current</span>
                    </li>
                    <li>
                      <span className="ph-history-count-value">{counts.previousHolders}</span>
                      <span className="ph-history-count-label">previous</span>
                    </li>
                    {counts.potentialHolders > 0 && (
                      <li>
                        <span className="ph-history-count-value">{counts.potentialHolders}</span>
                        <span className="ph-history-count-label">potential</span>
                      </li>
                    )}
                    {counts.manualHolders > 0 && (
                      <li>
                        <span className="ph-history-count-value">{counts.manualHolders}</span>
                        <span className="ph-history-count-label">manual</span>
                      </li>
                    )}
                  </ul>
                </div>

                <div className="ph-section-tools">
                  <button
                    type="button"
                    className="ph-order-btn ph-add-manual"
                    onClick={openCreateForm}
                  >
                    <Plus size={13} aria-hidden="true" />
                    Add Previous Position Holder
                  </button>
                  <button
                    type="button"
                    className="ph-order-btn"
                    onClick={() =>
                      setOrder((current) => (current === "recent" ? "oldest" : "recent"))
                    }
                    aria-label={`Sort personnel history: ${
                      order === "recent" ? "most recent first" : "oldest first"
                    }. Click to switch.`}
                  >
                    {order === "recent" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                    {order === "recent" ? "Most recent first" : "Oldest first"}
                  </button>
                </div>
              </div>

              {!position.currentEmployee && (
                <div className="ph-vacancy-banner">
                  <UserX size={16} aria-hidden="true" />
                  <div>
                    <p className="ph-vacancy-title">This position is currently vacant.</p>
                    <p className="ph-vacancy-detail">
                      Previous holders are listed below from the service records on file.
                    </p>
                  </div>
                </div>
              )}

              {orderedHolders.length > 0 ? (
                <ol className="ph-timeline">
                  {orderedHolders.map((holder) => (
                    <li
                      key={`${holder.source || "system"}-${
                        holder.manualHolderId || holder.personnelId || "unknown"
                      }-${holder.inclusiveFrom || "unknown"}`}
                      className="ph-timeline-item"
                    >
                      <span
                        className={`ph-timeline-dot${holder.isCurrent ? " is-current" : ""}`}
                        aria-hidden="true"
                      >
                        {holder.isCurrent ? <UserCheck size={13} /> : <History size={13} />}
                      </span>
                      <HolderCard
                        holder={holder}
                        returnTo={listUrl}
                        onEdit={openEditForm}
                        onDelete={setDeleteTarget}
                      />
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  icon={CalendarDays}
                  title="No personnel history recorded"
                  description="The service records on file do not identify a current or previous holder for this plantilla item."
                />
              )}
            </section>

            {form &&
              createPortal(
                <div
                  className="ph-overlay force-light-theme"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget) closeForm();
                  }}
                >
                  <div
                    className="ph-drawer"
                    role="dialog"
                    aria-modal="true"
                    aria-label={
                      editingManual
                        ? "Edit Previous Position Holder"
                        : "Add Previous Position Holder"
                    }
                  >
                    <div className="ph-drawer-head">
                      <div className="ph-drawer-heading">
                        <p className="ph-drawer-kicker">Position Title History</p>
                        <h2>
                          {editingManual
                            ? "Edit Previous Position Holder"
                            : "Add Previous Position Holder"}
                        </h2>
                        <p className="ph-drawer-sub">
                          For people who held this position but have no employee record in the
                          system. This never changes the current holder, which is detected from
                          employee and appointment data.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ph-drawer-close"
                        onClick={closeForm}
                        aria-label="Close"
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <div className="ph-drawer-body">
                      <div className="ph-section">
                        <div className="ph-section-head">
                          <h3>Holder information</h3>
                          <span className="ph-section-meta">* Required</span>
                        </div>
                        <div className="ph-manual-form">
                          {textField("holderName", "Full Name", true, "e.g. Juan D. Cruz")}
                          {textField("positionTitle", "Position Title")}
                          {textField("plantillaItemNumber", "Plantilla Item Number (if available)")}
                          {textField("positionId", "Position ID (if applicable)")}
                          {textField("officeAssignment", "Office / Place of Assignment")}
                          {textField("appointmentPeriod", "Employment / Appointment Period")}
                          {dateField("startDate", "Start Date / Assumption Date")}
                          {dateField("endDate", "End Date / Separation Date")}
                          <label className="ph-manual-field ph-manual-field--wide">
                            <span>Remarks / Historical Notes</span>
                            <textarea
                              rows={3}
                              value={form.remarks || ""}
                              className="ph-manual-input"
                              placeholder="Optional context for this historical holder"
                              onChange={(event) => updateFormField("remarks", event.target.value)}
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="ph-drawer-footer">
                      <button
                        type="button"
                        className="confirm-cancel-btn"
                        onClick={closeForm}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="confirm-primary-btn"
                        onClick={handleFormSave}
                        disabled={saving}
                      >
                        {saving ? "Saving..." : editingManual ? "Save Changes" : "Add Holder"}
                      </button>
                    </div>
                  </div>
                </div>,
                document.body,
              )}

            <ConfirmDialog
              open={Boolean(deleteTarget)}
              title="Remove this previous position holder?"
              message="This removes only the manually entered historical record. Employee records and system-detected holders are not affected."
              subject={deleteTarget?.employeeName}
              confirmLabel="Remove Holder"
              danger
              busy={deleting}
              onConfirm={handleDeleteConfirm}
              onCancel={() => setDeleteTarget(null)}
            />
          </>
        ) : null}
      </div>
    </>
  );
}
