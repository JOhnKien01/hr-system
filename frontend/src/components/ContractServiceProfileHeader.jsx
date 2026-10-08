import {
  ArrowLeft,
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
  statusText,
  hiredText,
  actionsDisabled = false,
  onExportCSV,
  onExportPDF,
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
    const nameParts = (fullName || "").trim().split(/\s+/).filter(Boolean);
    return `${nameParts[0]?.[0] || ""}${nameParts[nameParts.length - 1]?.[0] || ""}`.toUpperCase();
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
          <div className="profile-promote-stack contract-actions-stack">
            <div className="profile-export-menu" ref={exportMenuRef}>
              <div
                className="profile-export-trigger"
                title="Export Personal Information"
                onClick={() => {
                  if (!actionsDisabled) setExportMenuOpen((prev) => !prev);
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
                    disabled={actionsDisabled}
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
                    disabled={actionsDisabled}
                    title="Export as PDF"
                  >
                    <FileSignature size={14} />
                    <span>PDF</span>
                  </button>
                </div>
              )}
            </div>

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
  );
}
