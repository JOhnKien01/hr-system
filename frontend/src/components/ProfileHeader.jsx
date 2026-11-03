import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Trash2,
  ArrowUp,
  TrendingUp,
  Download,
  ArrowLeft,
  FolderOpen,
  Award,
  ChevronDown,
  Info,
  Plus,
} from "lucide-react";
import { PROFILE_EXPORT_OPTIONS } from "../utils/employeeExport";

// Personal and Contact information are edited field-by-field with an inline
// pencil icon in each row (see EditableRow). While an inline editor is open
// the page passes actionsDisabled so Delete / Promote can't fire.
function DisabledActionWithPopover({
  popoverId,
  onAddServiceRecord,
  open,
  onEnter,
  onLeave,
  onFocus,
  onBlur,
  children,
}) {
  return (
    <div
      className="profile-action-disabled-wrap"
      tabIndex={0}
      aria-describedby={open ? popoverId : undefined}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerDown={(event) => event.currentTarget.focus()}
    >
      {children}
      <div
        id={popoverId}
        className={`profile-action-popover${open ? " is-open" : ""}`}
        role="tooltip"
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <div className="profile-action-popover-header">
          <Info size={16} className="profile-action-popover-icon" />
          <strong className="profile-action-popover-title">Service record required</strong>
        </div>
        <p className="profile-action-popover-desc">
          Add at least one service record to enable this action.
        </p>
        <button
          type="button"
          className="profile-action-popover-btn"
          onClick={() => {
            onAddServiceRecord?.();
          }}
        >
          <Plus size={14} />
          <span>Add Service Record</span>
        </button>
      </div>
    </div>
  );
}

export default function ProfileHeader({
  employee,
  onPromote,
  onStepIncrement,
  onDelete,
  onOpenExport,
  onGenerateCertificate,
  onArchive,
  onAddServiceRecord,
  actionsDisabled = false,
  // True when the employee has no service record yet. Promote / Step Increment
  // both need an existing record as their baseline, so they stay disabled
  // until one exists — matching the backend, which rejects such a request.
  promoteDisabled = false,
  backToEmployees,
  backLabel = "Back to Employees",
  // Archived/trashed profiles are historical: only read-only actions
  // (certificate + export) are offered. Restore lives on the list pages.
  historical = false,
}) {
  // The Export control opens a list of the documents that can be exported:
  // all data first, then each section of the profile.
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef(null);

  // Only one of the two disabled-action popovers may be open at a time.
  const [openPopover, setOpenPopover] = useState(null);
  const closeTimerRef = useRef(null);
  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };
  const openPopoverNow = (id) => {
    clearCloseTimer();
    setOpenPopover(id);
  };
  const scheduleClosePopover = (id) => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpenPopover((prev) => (prev === id ? null : prev));
    }, 250);
  };
  useEffect(() => () => clearCloseTimer(), []);

  useEffect(() => {
    if (!exportOpen) return undefined;

    function handleClickOutside(event) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target)
      ) {
        setExportOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setExportOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [exportOpen]);

  const handleExportPick = (target) => {
    setExportOpen(false);
    onOpenExport?.(target);
  };

  const getInitials = () => {
    const first = (employee?.firstName || "").trim();
    const last = (employee?.lastName || "").trim();
    if (!first && !last) return "?";
    return `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  };

  return (
    <div className="profile-header-card">
      {backToEmployees && (
        <button
          type="button"
          className="profile-back-tab"
          onClick={backToEmployees}
        >
          <FolderOpen size={15} />
          <ArrowLeft size={14} />
          <span>{backLabel}</span>
        </button>
      )}

      <div className="profile-header-content">
        <div className="profile-left-section">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar">
              <span>{getInitials()}</span>
            </div>
          </div>

          <div className="profile-details">
            <h1>{employee?.fullName}</h1>
            <p className="profile-position">{employee?.position}</p>

            <div className="profile-meta">
              <span>{employee?.plantillaNo}</span>
            </div>
          </div>
        </div>

        <div className="profile-right">
          <div className="profile-actions-grid">
            <button
              type="button"
              className="profile-btn profile-certificate-btn"
              onClick={onGenerateCertificate}
              disabled={actionsDisabled}
            >
              <Award size={17} />
              <span>Generate Certificate</span>
            </button>

            {!historical && (promoteDisabled && !actionsDisabled ? (
              <DisabledActionWithPopover
                popoverId="promote-disabled-popover"
                onAddServiceRecord={onAddServiceRecord}
                open={openPopover === "promote"}
                onEnter={() => openPopoverNow("promote")}
                onLeave={() => scheduleClosePopover("promote")}
                onFocus={() => openPopoverNow("promote")}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    scheduleClosePopover("promote");
                }}
              >
                <button
                  type="button"
                  className="profile-promote-btn"
                  onClick={onPromote}
                  disabled={actionsDisabled || promoteDisabled}
                >
                  <ArrowUp size={17} />
                  <span>Promote</span>
                </button>
              </DisabledActionWithPopover>
            ) : (
              <button
                type="button"
                className="profile-promote-btn"
                onClick={onPromote}
                disabled={actionsDisabled || promoteDisabled}
              >
                <ArrowUp size={17} />
                <span>Promote</span>
              </button>
            ))}

            <div className="profile-export-menu" ref={exportMenuRef}>
              <button
                type="button"
                className="profile-export-trigger"
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((open) => !open)}
              >
                <Download size={15} />
                <span>Export</span>
                <ChevronDown
                  size={14}
                  className={`profile-export-chevron${exportOpen ? " open" : ""}`}
                />
              </button>

              {exportOpen && (
                <div className="profile-export-menu-panel" role="menu" aria-label="Export">
                  {Object.entries(PROFILE_EXPORT_OPTIONS).map(([target, option]) => (
                    <button
                      key={target}
                      type="button"
                      role="menuitem"
                      className="profile-export-menu-item"
                      onClick={() => handleExportPick(target)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!historical && (promoteDisabled && !actionsDisabled ? (
              <DisabledActionWithPopover
                popoverId="step-disabled-popover"
                onAddServiceRecord={onAddServiceRecord}
                open={openPopover === "step"}
                onEnter={() => openPopoverNow("step")}
                onLeave={() => scheduleClosePopover("step")}
                onFocus={() => openPopoverNow("step")}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    scheduleClosePopover("step");
                }}
              >
                <button
                  type="button"
                  className="profile-stepincrement-btn"
                  onClick={onStepIncrement}
                  disabled={actionsDisabled || promoteDisabled}
                >
                  <TrendingUp size={17} />
                  <span>Step Increment</span>
                </button>
              </DisabledActionWithPopover>
            ) : (
              <button
                type="button"
                className="profile-stepincrement-btn"
                onClick={onStepIncrement}
                disabled={actionsDisabled || promoteDisabled}
              >
                <TrendingUp size={17} />
                <span>Step Increment</span>
              </button>
            ))}

            {/* Record management pair: Archive + Delete share one grid
                cell (column 3, row 2) and sit side by side inside it —
                both change the employee's status. */}
            {!historical && (
              <div className="profile-danger-actions">
                <button
                  type="button"
                  className="profile-btn archive-action-button"
                  onClick={onArchive}
                  disabled={actionsDisabled}
                >
                  <Archive size={18} />
                  <span>Archive</span>
                </button>

                <button
                  type="button"
                  className="profile-btn delete-btn"
                  onClick={onDelete}
                  disabled={actionsDisabled}
                >
                  <Trash2 size={18} />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>

          {historical && (
            <p className="profile-promote-hint" role="note">
              This is a historical record and is read-only. Restore it from the
              Archive or Trash Bin to make changes.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
