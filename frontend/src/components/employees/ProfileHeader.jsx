import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Archive,
  Trash2,
  ArrowUp,
  TrendingUp,
  Download,
  ArrowLeft,
  FolderOpen,
  Award,
  ShieldAlert,
  Ban,
  ChevronDown,
  Info,
  Plus,
} from "lucide-react";
import { PROFILE_EXPORT_OPTIONS } from "../../utils/employeeExport";
import useDropdown from "../../hooks/useDropdown";
import usePermission from "../../hooks/usePermission";
import TagChips from "../tags/TagChips";

const SUSPENSION_ACTION_MESSAGE =
  "Action unavailable: This employee is currently under suspension.";

function SuspensionDisabledAction({
  active,
  variant,
  permissionDisabled = false,
  permissionMessage,
  children,
}) {
  const disabledReason = active || permissionDisabled;
  if (!disabledReason) return children;

  const message = active
    ? SUSPENSION_ACTION_MESSAGE
    : permissionMessage ||
      "Action unavailable: you do not have permission to perform this action.";

  return (
    <span
      className={`profile-action-suspension-wrap profile-action-suspension-wrap--${variant}`}
      role="note"
      tabIndex={0}
      title={message}
      aria-label={message}
    >
      {children}
    </span>
  );
}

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
  showPopover = true,
  variant,
  children,
}) {
  const wrapperClass = `profile-action-disabled-wrap${
    variant ? ` profile-action-disabled-wrap--${variant}` : ""
  }`;

  if (!showPopover) {
    return <div className={wrapperClass}>{children}</div>;
  }

  return (
    <div
      className={wrapperClass}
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
  onTagsChange,
  onSuspension,
  onRemoveSuspension,
  canCreateSuspension = true,
  canRemoveSuspension = true,
  hasActiveSuspension = false,
  suspensionActive = false,
  underSuspension = false,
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
  // Which historical state this is — used only to word the read-only badge's
  // tooltip ("Restore it from the Archive / Trash Bin"). Archived and trashed
  // records both hide Generate Certificate and show the compact badge.
  trashed = false,
}) {
  const navigate = useNavigate();

  // Permission-based gating: when an admin has disabled an action for this
  // account, the corresponding button is disabled (grayed out) just like the
  // active-suspension gating above. Server-side checks remain authoritative.
  const canPromotePerm = usePermission("employees", "promote");
  const canStepPerm = usePermission("employees", "stepIncrement");
  const canDeletePerm = usePermission("employees", "delete");
  const canArchivePerm = usePermission("employees", "archive");
  const canCertificatePerm = usePermission("employees", "certificatesCreate");
  const canCreateSuspensionPerm = usePermission("employees", "createSuspension");
  const canRemoveSuspensionPerm = usePermission("employees", "removeSuspension");

  // The Export control opens a list of the documents that can be exported:
  // all data first, then each section of the profile.
  const [exportOpen, setExportOpen] = useDropdown();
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
  }, [exportOpen, setExportOpen]);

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
    <div className={`profile-header-card profile-header-card--employee${underSuspension ? " profile-header-card--suspended" : ""}`}>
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
            <div className="profile-name-grid">
              {employee?.firstName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--green-underline">
                    {employee.firstName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--green">
                    <span className="profile-name-dot profile-name-dot--green" />
                    First Name
                  </span>
                </span>
              )}
              {employee?.middleName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--purple-underline">
                    {employee.middleName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--purple">
                    <span className="profile-name-dot profile-name-dot--purple" />
                    Middle Name
                  </span>
                </span>
              )}
                            {employee?.lastName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--blue-underline">
                    {employee.lastName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--blue">
                    <span className="profile-name-dot profile-name-dot--blue" />
                    Last Name
                  </span>
                </span>
              )}
              {(employee?.suffixName || employee?.suffix || employee?.suffix_name) && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--amber-underline">
                    {employee?.suffixName || employee?.suffix || employee?.suffix_name}
                  </span>
                  <span className="profile-name-badge profile-name-badge--amber">
                    <span className="profile-name-dot profile-name-dot--amber" />
                    Suffix
                  </span>
                </span>
              )}
              {!employee?.firstName && !employee?.middleName && !employee?.lastName && (
                <span className="profile-name-part">{employee?.fullName}</span>
              )}
            </div>

            <p className="profile-position">{employee?.position}</p>

            <div className="profile-meta">
              {/* Always the latest employee row's item number; a missing
                  number gets the app's placeholder instead of an empty line. */}
              {(() => {
                const plantillaId = employee?.plantillaId ?? employee?.plantilla_id;
                const plantillaNo = employee?.plantillaNo || "—";
                return plantillaId ? (
                  <button
                    type="button"
                    className="profile-meta-plantilla-link"
                    title="View plantilla position"
                    onClick={() => navigate(`/positions/detail/${plantillaId}`)}
                  >
                    {plantillaNo}
                  </button>
                ) : (
                  <span>{plantillaNo}</span>
                );
              })()}
            </div>
          </div>
        </div>

        {employee?.id && (
          <div className="profile-header-tags">
            <TagChips
              tags={employee.tags || []}
              personnelId={employee.id}
              onChange={onTagsChange}
              readOnly={historical}
            />
          </div>
        )}

        <div className="profile-right">
          <div className="profile-actions-grid">
            {!historical && (
              <SuspensionDisabledAction
                active={suspensionActive}
                variant="certificate"
                permissionDisabled={!canCertificatePerm}
                permissionMessage="Action unavailable: you do not have permission to generate certificates."
              >
                <button
                  type="button"
                  className="profile-btn profile-certificate-btn"
                  onClick={onGenerateCertificate}
                  disabled={actionsDisabled || suspensionActive || !canCertificatePerm}
                >
                  <Award size={17} />
                  <span>Generate Certificate</span>
                </button>
              </SuspensionDisabledAction>
            )}

            {!historical && (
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
                showPopover={promoteDisabled && !actionsDisabled && !suspensionActive && canPromotePerm}
                variant="promote"
              >
                <SuspensionDisabledAction
                  active={suspensionActive}
                  variant="promote"
                  permissionDisabled={!canPromotePerm}
                  permissionMessage="Action unavailable: you do not have permission to promote employees."
                >
                  <button
                    type="button"
                    className="profile-promote-btn"
                    onClick={onPromote}
                    disabled={actionsDisabled || suspensionActive || promoteDisabled || !canPromotePerm}
                  >
                    <ArrowUp size={17} />
                    <span>Promote</span>
                  </button>
                </SuspensionDisabledAction>
              </DisabledActionWithPopover>
            )}

            <div className="profile-export-menu" ref={exportMenuRef}>
              <button
                type="button"
                className="profile-export-trigger"
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((open) => !open)}
                disabled={actionsDisabled}
              >
                <Download size={15} />
                <span>Export</span>
                <ChevronDown
                  size={14}
                  className={`profile-export-chevron${exportOpen ? " open" : ""}`}
                />
              </button>

              {exportOpen && (
                <div className="profile-export-menu-panel" role="menu">
                  <div
                    className="profile-export-menu-context"
                    style={{
                      padding: "8px 12px 6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      lineHeight: 1.4,
                      color: "var(--text-secondary, #6b7280)",
                    }}
                  >
                  </div>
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

            {/* Compact read-only marker for historical (archived / trashed)
                records — sits in the action grid beside Export. The full
                explanation lives in the hover tooltip. */}
            {historical && (
              <span
                className="profile-readonly-badge"
                role="note"
                title={
                  trashed
                    ? "This is a historical record and is read-only. Restore it from the Trash Bin to make changes."
                    : "This is a historical record and is read-only. Restore it from the Archive to make changes."
                }
              >
                <Info size={13} aria-hidden="true" />
                <span>Historical record · Read-only</span>
              </span>
            )}

             {!historical && hasActiveSuspension ? (
              <SuspensionDisabledAction
                active={false}
                variant="remove-suspension"
                permissionDisabled={!canRemoveSuspensionPerm}
                permissionMessage="Action unavailable: you do not have permission to remove suspensions."
              >
                <button
                  type="button"
                  className="profile-btn profile-remove-suspension-btn"
                  onClick={onRemoveSuspension}
                  disabled={actionsDisabled || !canRemoveSuspensionPerm}
                >
                  <Ban size={17} />
                  <span>Remove Suspension</span>
                </button>
              </SuspensionDisabledAction>
            ) : (!historical && !hasActiveSuspension ? (
              <SuspensionDisabledAction
                active={false}
                variant="suspension"
                permissionDisabled={!canCreateSuspensionPerm}
                permissionMessage="Action unavailable: you do not have permission to create suspensions."
              >
                <button
                  type="button"
                  className="profile-btn profile-suspension-btn suspension-action-btn"
                  onClick={onSuspension}
                  disabled={actionsDisabled || !canCreateSuspensionPerm}
                >
                  <ShieldAlert size={17} />
                  <span>Suspension</span>
                </button>
              </SuspensionDisabledAction>
            ) : null)}

            {!historical && (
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
                showPopover={promoteDisabled && !actionsDisabled && !suspensionActive && canStepPerm}
                variant="step"
              >
                <SuspensionDisabledAction
                  active={suspensionActive}
                  variant="step"
                  permissionDisabled={!canStepPerm}
                  permissionMessage="Action unavailable: you do not have permission to perform step increments."
                >
                  <button
                    type="button"
                    className="profile-stepincrement-btn"
                    onClick={onStepIncrement}
                    disabled={actionsDisabled || suspensionActive || promoteDisabled || !canStepPerm}
                  >
                    <TrendingUp size={17} />
                    <span>Step Increment</span>
                  </button>
                </SuspensionDisabledAction>
              </DisabledActionWithPopover>
            )}

            {/* Record management pair: Archive + Delete share one grid
                cell (column 3, row 2) and sit side by side inside it —
                both change the employee's status. */}
            {!historical && (
              <div className="profile-danger-actions">
                <SuspensionDisabledAction
                  active={suspensionActive}
                  variant="archive"
                  permissionDisabled={!canArchivePerm}
                  permissionMessage="Action unavailable: you do not have permission to archive employees."
                >
                  <button
                    type="button"
                    className="profile-btn archive-action-button"
                    onClick={onArchive}
                    disabled={actionsDisabled || suspensionActive || !canArchivePerm}
                  >
                    <Archive size={18} />
                    <span>Archive</span>
                  </button>
                </SuspensionDisabledAction>

                <SuspensionDisabledAction
                  active={suspensionActive}
                  variant="delete"
                  permissionDisabled={!canDeletePerm}
                  permissionMessage="Action unavailable: you do not have permission to delete employees."
                >
                  <button
                    type="button"
                    className="profile-btn delete-btn"
                    onClick={onDelete}
                    disabled={actionsDisabled || suspensionActive || !canDeletePerm}
                  >
                    <Trash2 size={18} />
                    <span>Delete</span>
                  </button>
                </SuspensionDisabledAction>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
