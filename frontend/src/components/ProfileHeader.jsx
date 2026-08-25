import {
  Camera,
  Trash2,
  Pencil,
  ArrowUp,
} from "lucide-react";
import { useRef, useState } from "react";


export default function ProfileHeader({
  employee,
  onEdit,
  isEditing,
  onPromote,
  onDelete,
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


        {/* DELETE */}

        <button
          type="button"
          className="profile-btn delete-btn"
          onClick={onDelete}
        >

          <Trash2 size={18} />

          <span>
            Delete
          </span>

        </button>


        {/* EDIT */}

        <button
          type="button"
          className={`profile-btn edit-btn ${
            isEditing ? "editing" : ""
          }`}
          onClick={onEdit}
        >

          <Pencil size={18} />

          <span>
            {isEditing
              ? "Editing"
              : "Edit"}
          </span>

        </button>


        {/* PROMOTE */}

        <button
          type="button"
          className="profile-promote-btn"
          onClick={onPromote}
        >

          <ArrowUp size={17} />

          <span>
            Promote
          </span>

        </button>


      </div>

    </div>

  );

}