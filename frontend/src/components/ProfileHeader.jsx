import {
  Camera,
  Trash2,
  Pencil,
  ArrowUp,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

// Plantilla Information and Suspension are intentionally not editable
// from the profile Update flow — only Personal and Contact remain.
const EDIT_SECTIONS = [
  { key: "personal", label: "PERSONAL INFORMATION" },
  { key: "contact", label: "CONTACT INFORMATION" },
];

export default function ProfileHeader({
  employee,
  onEdit,
  editingSection,
  activeTab,
  onPromote,
  onDelete,
  suspensionBadgeText,
}) {
  const fileInputRef = useRef(null);
  const [photo, setPhoto] = useState(employee.photo);
  const [showSectionPicker, setShowSectionPicker] = useState(false);

  const isEditing = Boolean(editingSection);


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

  const handleUpdateClick = () => {
    if (isEditing) {
      // already editing something -> cancel it
      onEdit(null);
    } else {
      setShowSectionPicker(true);
    }
  };

  const handlePickSection = (sectionKey) => {
    onEdit(sectionKey);
    setShowSectionPicker(false);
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
            <button
              type="button"
              className="profile-btn delete-btn"
              onClick={onDelete}
              disabled={showSectionPicker || isEditing}
            >
              <Trash2 size={18} />
              <span>Delete</span>
            </button>

            {activeTab === "personal" && (
              <button
                type="button"
                className={`profile-btn edit-btn ${isEditing ? "editing" : ""}`}
                onClick={handleUpdateClick}
              >
                <Pencil size={18} />
                <span>{isEditing ? "Cancel Update" : "Update"}</span>
              </button>
            )}

            <button
              type="button"
              className="profile-promote-btn"
              onClick={onPromote}
              disabled={showSectionPicker || isEditing}
            >
              <ArrowUp size={17} />
              <span>Promote</span>
            </button>
          </>
        )}

      </div>

{/* =================================================
          SECTION PICKER POPUP
      ================================================= */}
      {showSectionPicker && (
        <div className="section-picker-overlay" onClick={() => setShowSectionPicker(false)}>
          <div className="section-picker-modal" onClick={(e) => e.stopPropagation()}>
            <div className="section-picker-header">
              <h3>What do you want to Update?</h3>
              <button
                type="button"
                className="section-picker-close"
                onClick={() => setShowSectionPicker(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="section-picker-list">
              {EDIT_SECTIONS.map((section) => (
                <button
                  key={section.key}
                  type="button"
                  className="section-picker-option"
                  onClick={() => handlePickSection(section.key)}
                >
                  {section.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}


    </div>

  );

}