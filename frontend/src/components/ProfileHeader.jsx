import {
  Download,
  Pencil,
} from "lucide-react";

export default function ProfileHeader({ employee }) {
  const getStatusClass = (status) => {
    switch (status.toLowerCase()) {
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

      {/* LEFT SIDE */}

      <div className="profile-left">

        <div className="profile-avatar">

          {employee.photo ? (
            <img
              src={employee.photo}
              alt={employee.fullName}
            />
          ) : (
            <span>{employee.initials}</span>
          )}

        </div>

        <div className="profile-details">

          <h1>{employee.fullName}</h1>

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

      {/* RIGHT SIDE */}

      <div className="profile-right">

        <span className={getStatusClass(employee.status)}>
          {employee.status}
        </span>

        <button className="profile-btn export-btn">

          <Download size={18} />

          Export

        </button>

        <button className="profile-btn edit-btn">

          <Pencil size={18} />

          Edit

        </button>

      </div>

    </div>
  );
}