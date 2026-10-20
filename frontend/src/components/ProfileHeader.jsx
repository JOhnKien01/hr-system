import {
  Archive,
  Trash2,
  ArrowUp,
  TrendingUp,
  Download,
  FileSignature,
  ChevronDown,
  FileSpreadsheet,
  ArrowLeft,
  FolderOpen,
  Award,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Personal and Contact information are edited field-by-field with an inline
// pencil icon in each row (see EditableRow). While an inline editor is open
// the page passes actionsDisabled so Delete / Promote can't fire.
export default function ProfileHeader({
  employee,
  activeTab,
  onPromote,
  onStepIncrement,
  onDelete,
  onExportPersonalCSV,
  onExportPersonalPDF,
  onExportPersonalXLSX,
  onExportServiceCSV,
  onExportServicePDF,
  onExportServiceXLSX,
  onExportSuspensionCSV,
  onExportSuspensionPDF,
  onGenerateCertificate,
  onArchive,
  actionsDisabled = false,
  // True when the employee has no service record yet. Promote / Step Increment
  // both need an existing record as their baseline, so they stay disabled
  // until one exists — matching the backend, which rejects such a request.
  promoteDisabled = false,
  backToEmployees,
}) {
  const exportMenuRef = useRef(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  useEffect(() => {
    if (!exportMenuOpen) return;

    const handleClickOutside = (event) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target)
      ) {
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close the dropdown whenever the active tab changes
    setExportMenuOpen(false);
  }, [activeTab]);

  const getExportConfig = () => {
    switch (activeTab) {
      case "personal":
        return {
          label: "Export Personal Information",
          csvHandler: onExportPersonalCSV,
          pdfHandler: onExportPersonalPDF,
          xlsxHandler: onExportPersonalXLSX,
        };
      case "history":
        return {
          label: "Export Service Records",
          csvHandler: onExportServiceCSV,
          pdfHandler: onExportServicePDF,
          xlsxHandler: onExportServiceXLSX,
        };
      case "suspension":
        return {
          label: "Export Suspension Records",
          csvHandler: onExportSuspensionCSV,
          pdfHandler: onExportSuspensionPDF,
        };
      default:
        return null;
    }
  };

  const getInitials = () => {
    const first = (employee?.firstName || "").trim();
    const last = (employee?.lastName || "").trim();
    if (!first && !last) return "?";
    return `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  };

  const config = getExportConfig();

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
          <span>Back to Employees</span>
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

            <button
              type="button"
              className="profile-promote-btn"
              onClick={onPromote}
              disabled={actionsDisabled || promoteDisabled}
              title={promoteDisabled ? "Add a service record before promoting" : undefined}
            >
              <ArrowUp size={17} />
              <span>Promote</span>
            </button>

            {config && (
              <div className="profile-export-menu" ref={exportMenuRef}>
                <div
                  className="profile-export-trigger"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                >
                  <Download size={15} />
                  <span>{config.label}</span>
                  <ChevronDown
                    size={14}
                    className={exportMenuOpen ? "open" : ""}
                  />
                </div>

                {exportMenuOpen && (
                  <div className="profile-export-menu-panel" role="menu">
                    <button
                      type="button"
                      className="profile-export-menu-item"
                      role="menuitem"
                      onClick={() => {
                        config.csvHandler?.();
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
                        config.pdfHandler?.();
                        setExportMenuOpen(false);
                      }}
                      title="Export as PDF"
                    >
                      <FileSignature size={14} />
                      <span>PDF</span>
                    </button>

                    {config.xlsxHandler && (
                      <button
                        type="button"
                        className="profile-export-menu-item"
                        role="menuitem"
                        onClick={() => {
                          config.xlsxHandler();
                          setExportMenuOpen(false);
                        }}
                        title="Export as XLSX"
                      >
                        <FileSpreadsheet size={14} />
                        <span>XLSX</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="profile-stepincrement-btn"
              onClick={onStepIncrement}
              disabled={actionsDisabled || promoteDisabled}
              title={promoteDisabled ? "Add a service record before incrementing the step" : undefined}
            >
              <TrendingUp size={17} />
              <span>Step Increment</span>
            </button>

            {/* Record management pair: Archive + Delete share one grid
                cell (column 3, row 2) and sit side by side inside it —
                both change the employee's status. */}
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
