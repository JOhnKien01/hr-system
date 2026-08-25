import {
  Camera,
  Pencil,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

export default function ContractServiceProfileHeader({
  employee,
  isEditing,
  onEdit,
  onCancel,
}) {
  const fileInputRef = useRef(null);
  const [photo, setPhoto] = useState(employee.photo);

  const getInitials = () => {
    const firstName = employee.firstName?.trim();
    const lastName = employee.lastName?.trim();

    if (firstName || lastName) {
      return `${firstName?.[0] || ""}${lastName?.[0] || ""}`.toUpperCase();
    }

    const nameParts = employee.fullName?.trim().split(/\s+/).filter(Boolean) || [];
    return `${nameParts[0]?.[0] || ""}${nameParts.at(-1)?.[0] || ""}`.toUpperCase();
  };

  const handlePhotoChange = (event) => {
    const selectedFile = event.target.files?.[0];

    if (selectedFile) {
      setPhoto(URL.createObjectURL(selectedFile));
    }
  };

  const getStatusClass = (status) => {
    switch (
      status?.toLowerCase()
    ) {

      case "contract of service":
        return "status contractofservice";

      case "job order":
        return "status joborder";

      default:
        return "status";
    }
  };

  return (
    <div className="contract-profile-header">

      {/* =================================================
          LEFT SIDE
      ================================================= */}

      <div className="contract-profile-left">

        <div className="contract-profile-avatar-wrap">
          <div className="contract-profile-avatar">

          {photo ? (
            <img
              src={photo}
              alt={`${employee.fullName} profile`}
            />
          ) : (
            <span>{getInitials()}</span>
          )}

          </div>

          <button
            type="button"
            className="contract-profile-photo-button"
            aria-label="Change profile picture"
            title="Change profile picture"
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera size={15} />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="contract-profile-photo-input"
            onChange={handlePhotoChange}
          />
        </div>


        <div className="contract-profile-details">

          <h1>
            {employee.fullName}
          </h1>

          <p className="contract-profile-position">
            {employee.position}
          </p>

          <div className="contract-profile-meta">

            <span>
              {employee.contractNo}
            </span>

            <span
              className={getStatusClass(
                employee.status
              )}
            >
              {employee.status}
            </span>

          </div>

        </div>

      </div>


      {/* =================================================
          RIGHT SIDE
      ================================================= */}

     <div className="contract-profile-right">

        {!isEditing ? (
          <button
            type="button"
            className="contract-profile-btn edit-btn"
            onClick={onEdit}
          >
            <Pencil size={18} />

            Update
          </button>
        ) : (
          <button
            type="button"
            className="contract-profile-btn cancel-edit-btn"
            onClick={onCancel}
          >
            <X size={18} />

            Cancel
          </button>
        )}

      </div>

    </div>
  );
}
