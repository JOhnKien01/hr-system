import {
  Download,
  Pencil,
} from "lucide-react";


export default function ProfileHeader({
  employee,
  onEdit,
  isEditing,
}) {

  const getStatusClass = (status) => {

    switch (status?.toLowerCase()) {

      case "permanent":
        return "status permanent";

      case "casual":
        return "status casual";

      case "contractual":
        return "status contractual";

      case "job order":
        return "status joborder";

      default:
        return "status";

    }

  };


  return (

    <div className="profile-header">


      {/* =================================================
          LEFT SIDE
      ================================================= */}

      <div className="profile-left">

        <div className="profile-avatar">

          {employee.photo ? (

            <img
              src={employee.photo}
              alt={employee.fullName}
            />

          ) : (

            <span>
              {employee.initials}
            </span>

          )}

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


        {/* EXPORT */}

        <button
          type="button"
          className="profile-btn export-btn"
        >

          <Download size={18} />

          Export

        </button>


        {/* EDIT */}

        <button
          type="button"
          className={`profile-btn edit-btn ${
            isEditing
              ? "editing"
              : ""
          }`}
          onClick={onEdit}
        >

          <Pencil size={18} />

          {isEditing
            ? "Editing"
            : "Edit"}

        </button>


      </div>

    </div>

  );

}