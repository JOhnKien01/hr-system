import {
  Trash2,
  Pencil,
  ArrowUp,
} from "lucide-react";


export default function ProfileHeader({
  employee,
  onEdit,
  isEditing,
  onPromote,
  onDelete,
}) {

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