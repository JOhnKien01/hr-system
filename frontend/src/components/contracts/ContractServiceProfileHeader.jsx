import {
  ArrowLeft,
  Archive,
  Award,
  Download,
  FileSignature,
  FolderOpen,
  Trash2,
} from "lucide-react";
import usePermission from "../../hooks/usePermission";
import TagChips from "../tags/TagChips";

// Contract profile header rebuilt on the employee ProfileHeader pattern:
// folder-tab back button on the card's top-right edge, avatar + name on
// the left, Export / Delete stacked on the right. Only the content
// (labels, contract data, no Promote flow) differs — all classes and
// styling come from the shared employee profile stylesheet.
export default function ContractServiceProfileHeader({
  fullName,
  firstName,
  middleName,
  lastName,
  suffixName,
  statusText,
  hiredText,
  actionsDisabled = false,
  onGenerateCertificate,
  onOpenExport,
  onManageContract,
  onArchive,
  onDelete,
  onBack,
  tags = [],
  personnelId = null,
  onTagsChange,
  backLabel = "Back to Contract of Service",
  // Archived/trashed contract records only offer read-only actions.
  historical = false,
}) {
  const canCertificatePerm = usePermission("contracts", "certificatesCreate");
  const canManageContractPerm = usePermission("contracts", "contractDecision");
  const canArchivePerm = usePermission("contracts", "archive");
  const canDeletePerm = usePermission("contracts", "delete");

  const getInitials = () => {
    const first = (firstName || "").trim();
    const last = (lastName || "").trim();
    if (!first && !last) return "?";
    return `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  };

  return (
    <div className="profile-header-card profile-header-card--contract">
      {onBack && (
        <button
          type="button"
          className="profile-back-tab"
          onClick={onBack}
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
              {firstName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--green-underline">
                    {firstName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--green">
                    <span className="profile-name-dot profile-name-dot--green" />
                    First Name
                  </span>
                </span>
              )}
              {middleName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--purple-underline">
                    {middleName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--purple">
                    <span className="profile-name-dot profile-name-dot--purple" />
                    Middle Name
                  </span>
                </span>
              )}
                            {lastName && (
                <span className="profile-name-group">
                  <span className="profile-name-part profile-name-part--blue-underline">
                    {lastName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--blue">
                    <span className="profile-name-dot profile-name-dot--blue" />
                    Last Name
                  </span>
                </span>
              )}
              {suffixName && (
                <span className="profile-name-group">
                                    <span className="profile-name-part profile-name-part--amber-underline">
                    {suffixName}
                  </span>
                  <span className="profile-name-badge profile-name-badge--amber">
                    <span className="profile-name-dot profile-name-dot--amber" />
                    Suffix
                  </span>
                </span>
              )}
              {!firstName && !middleName && !lastName && (
                <span className="profile-name-part">{fullName}</span>
              )}
            </div>
            <p className="profile-position">{statusText}</p>

            {hiredText && (
              <div className="profile-meta">
                <span>{hiredText}</span>
              </div>
            )}
          </div>
        </div>

        {personnelId && (
          <div className="profile-header-tags">
            <TagChips
              tags={tags}
              personnelId={personnelId}
              onChange={onTagsChange}
              readOnly={historical}
            />
          </div>
        )}

        <div className="profile-right">
          {/* Same shape as the employee profile header:
              Row 1 — Generate Certificate (column 1) | Export (column 2)
              Row 2 — Archive | Delete stacked side by side under Export. */}
          <div className="contract-actions-grid">
            <button
              type="button"
              className="profile-btn profile-certificate-btn"
              onClick={onGenerateCertificate}
              disabled={actionsDisabled || !canCertificatePerm}
            >
              <Award size={17} />
              <span>Generate Certificate</span>
            </button>

            <div className="profile-export-menu">
              <button
                type="button"
                className="profile-export-trigger"
                onClick={onOpenExport}
                disabled={actionsDisabled}
              >
                <Download size={15} />
                <span>Export Contract Information</span>
              </button>
            </div>

            {/* Contract decision (renew / do not renew) — sits under
                Generate Certificate, the same cell the employee profile
                uses for Promote. */}
            {!historical && (
              <button
                type="button"
                className="profile-btn profile-manage-btn"
                onClick={onManageContract}
                disabled={actionsDisabled || !canManageContractPerm}
              >
                <FileSignature size={17} />
                <span>Manage Contract</span>
              </button>
            )}

            {/* Record management pair — Archive + Delete share one grid
                cell (under Export) and sit side by side inside it. */}
            {!historical && (
            <div className="profile-danger-actions">
              <button
                type="button"
                className="profile-btn archive-action-button"
                onClick={onArchive}
                disabled={actionsDisabled || !canArchivePerm}
              >
                <Archive size={18} />
                <span>Archive</span>
              </button>

              <button
                type="button"
                className="profile-btn delete-btn"
                onClick={onDelete}
                disabled={actionsDisabled || !canDeletePerm}
              >
                <Trash2 size={18} />
                <span>Delete</span>
              </button>
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
