import {
  Camera,
  Trash2,
  ArrowUp,
  TrendingUp,
  Download,
  FileSignature,
} from "lucide-react";
import { useRef, useState } from "react";

// The old Update button and its "What do you want to Update?"
// section picker were removed — Personal and Contact information
// are now edited field-by-field with an inline pencil icon in each
// row (see EditableRow). While an inline editor is open the page
// passes actionsDisabled so Delete / Promote can't fire.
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

    <div className="profile-header">


      {/* =================================================
          LEFT SIDE
      ================================================= */}

      <div className="profile-left">

        <div className="profile-avatar-wrap">
          <div className="profile-avatar">

          {photo ? (

            <img
              src={photo}
              alt={`${employee.fullName} profile`}
            />

          ) : (

            <span>
              {getInitials()}
            </span>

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

          <h1>
            {employee.fullName}
          </h1>


          <p className="profile-position">
            {employee.position}
          </p>


          <div className="profile-meta">

            <span>
              {employee.plantillaNo}
            </span>

          </div>

        </div>

      </div>


      {/* =================================================
          RIGHT SIDE
      ================================================= */}

      <div className="profile-right">

        {activeTab === "suspension" && suspensionBadgeText && (
          <span className="profile-suspension-badge">{suspensionBadgeText}</span>
        )}

        {(activeTab === "personal" || activeTab === "history") && (
          <>
            {/* Solo export — Download this employee's record as CSV / PDF */}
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

            {/* Promote + Step Increment stacked vertically with
                Delete at the bottom — step increment is its own
                entry point now and no longer a promotion type
                inside the Promote form. */}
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

  );

}