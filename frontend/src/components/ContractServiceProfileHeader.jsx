import {
  Download,
  Pencil,
  X,
} from "lucide-react";

export default function ContractServiceProfileHeader({
  employee,
  isEditing,
  onEdit,
  onCancel,
}) {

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

        <div className="contract-profile-avatar">

          {employee.photo ? (
            <img
              src={employee.photo}
              alt={employee.fullName}
            />
          ) : (
            <span>
              {employee.fullName
                ?.split(" ")
                .filter(Boolean)
                .map(
                  (name) =>
                    name[0]
                )
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
          )}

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

{/*       <button
          type="button"
          className="contract-profile-btn export-btn"
        >
          <Download size={18} />

          Export
        </button>*/}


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