import {
  Camera,
  Trash2,
  ArrowUp,
  TrendingUp,
  Download,
  FileSignature,
  ArrowLeft,
  FolderOpen,
} from "lucide-react";
import { useRef, useState } from "react";

// Personal and Contact information are edited field-by-field with an inline
// pencil icon in each row (see EditableRow). While an inline editor is open
// the page passes actionsDisabled so Delete / Promote can't fire.
export default function ProfileHeader({
  employee,
  activeTab,
  onPromote,
  onStepIncrement,
  onDelete,
  onExportCSV,
  onExportPDF,
  suspensionBadgeText,
  actionsDisabled = false,
  backToEmployees,
}) {
  const fileInputRef = useRef(null);
  const [photo, setPhoto] = useState(employee.photo);

  const getInitials = () => {
    const nameParts = employee.fullName?.trim().split(/\s+/).filter(Boolean) || [];
    return `${nameParts[0]?.[0] || ""}${nameParts[nameParts.length - 1]?.[0] || ""}`.toUpperCase();
  };

  const handlePhotoChange = (event) => {
    const selectedFile = event.target.files?.[0];

    if (selectedFile) {
      setPhoto(URL.createObjectURL(selectedFile));
    }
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
          <span>Back to Employees</span>
        </button>
      )}

      <div className="profile-header-content">
        <div className="profile-left-section">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar">
              {photo ? (
                <img src={photo} alt={`${employee.fullName} profile`} />
              ) : (
                <span>{getInitials()}</span>
              )}
            </div>

            <button
              type="button"
              className="profile-photo-button"
              aria-label="Change profile picture"
              title="Change profile picture"
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={16} />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="profile-photo-input"
              onChange={handlePhotoChange}
            />
          </div>

          <div className="profile-details">
            <h1>{employee.fullName}</h1>

            <p className="profile-position">{employee.position}</p>

            <div className="profile-meta">
              <span>{employee.plantillaNo}</span>
            </div>
          </div>
        </div>

        <div className="profile-right">
          {activeTab === "suspension" && suspensionBadgeText && (
            <span className="profile-suspension-badge">{suspensionBadgeText}</span>
          )}

          {(activeTab === "personal" || activeTab === "history") && (
            <>
              <div className="profile-export-stack">
                <button
                  type="button"
                  className="profile-export-btn"
                  onClick={onExportCSV}
                  disabled={actionsDisabled}
                  title="Export this employee's record as CSV"
                >
                  <Download size={15} />
                  <span>Export CSV</span>
                </button>

                <button
                  type="button"
                  className="profile-export-btn"
                  onClick={onExportPDF}
                  disabled={actionsDisabled}
                  title="Export this employee's record as PDF"
                >
                  <FileSignature size={15} />
                  <span>Export PDF</span>
                </button>
              </div>

              <div className="profile-promote-stack">
                <button
                  type="button"
                  className="profile-promote-btn"
                  onClick={onPromote}
                  disabled={actionsDisabled}
                >
                  <ArrowUp size={17} />
                  <span>Promote</span>
                </button>

                <button
                  type="button"
                  className="profile-stepincrement-btn"
                  onClick={onStepIncrement}
                  disabled={actionsDisabled}
                >
                  <TrendingUp size={17} />
                  <span>Step Increment</span>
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
