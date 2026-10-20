import {
  ArrowLeft,
  Archive,
  Award,
  ChevronDown,
  Download,
  FileSignature,
  FolderOpen,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Contract profile header rebuilt on the employee ProfileHeader pattern:
// folder-tab back button on the card's top-right edge, avatar + name on
// the left, Export / Delete stacked on the right. Only the content
// (labels, contract data, no Promote flow) differs — all classes and
// styling come from the shared employee profile stylesheet.
export default function ContractServiceProfileHeader({
  fullName,
  firstName,
  lastName,
  statusText,
  hiredText,
  actionsDisabled = false,
  onGenerateCertificate,
  onExportCSV,
  onExportPDF,
  onArchive,
  onDelete,
  onBack,
}) {
  const exportMenuRef = useRef(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  useEffect(() => {
    if (!exportMenuOpen) return;

    const handleClickOutside = (event) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) {
        setExportMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [exportMenuOpen]);

  const getInitials = () => {
    const first = (firstName || "").trim();
    const last = (lastName || "").trim();
    if (!first && !last) return "?";
    return `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  };

  return (
    <div className="profile-header-card">
      {onBack && (
        <button
          type="button"
          className="profile-back-tab"
          onClick={onBack}
        >
          <FolderOpen size={15} />
          <ArrowLeft size={14} />
          <span>Back to Contract of Service</span>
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
            <h1>{fullName}</h1>
            <p className="profile-position">{statusText}</p>

            {hiredText && (
              <div className="profile-meta">
                <span>{hiredText}</span>
              </div>
            )}
          </div>
        </div>

        <div className="profile-right">
          {/* Same shape as the employee profile header:
              Row 1 — Generate Certificate (column 1) | Export (column 2)
              Row 2 — Archive | Delete stacked side by side under Export. */}
          <div className="contract-actions-grid">
            <button
              type="button"
              className="profile-btn profile-certificate-btn"
              onClick={onGenerateCertificate}
              disabled={actionsDisabled}
            >
              <Award size={17} />
              <span>Generate Certificate</span>
            </button>

            <div className="profile-export-menu" ref={exportMenuRef}>
              <div
                className="profile-export-trigger"
                title="Export Personal Information"
                onClick={() => {
                  setExportMenuOpen((prev) => !prev);
                }}
              >
                <Download size={15} />
                <span>Export Personal Information</span>
                <ChevronDown size={14} className={exportMenuOpen ? "open" : ""} />
              </div>

              {exportMenuOpen && (
                <div className="profile-export-menu-panel" role="menu">
                  <button
                    type="button"
                    className="profile-export-menu-item"
                    role="menuitem"
                    onClick={() => {
                      onExportCSV?.();
                      setExportMenuOpen(false);
                    }}
                    title="Export as CSV"
                  >
                    <Download size={14} />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    className="profile-export-menu-item"
                    role="menuitem"
                    onClick={() => {
                      onExportPDF?.();
                      setExportMenuOpen(false);
                    }}
                    title="Export as PDF"
                  >
                    <FileSignature size={14} />
                    <span>PDF</span>
                  </button>
                </div>
              )}
            </div>

            {/* Record management pair — Archive + Delete share one grid
                cell (under Export) and sit side by side inside it. */}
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
          </div>
        </div>
      </div>
    </div>
  );
}
