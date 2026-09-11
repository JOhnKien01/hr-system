import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";


export default function EmployeeRow({
  row,
  columns,
  onContextMenu,
  onDelete,
  isDeleting = false,
}) {

  const navigate = useNavigate();


  // ==========================================
  // OPEN EMPLOYEE PROFILE
  // ==========================================

  const handleRowClick = () => {

    if (isDeleting) {
      return;
    }

    navigate(
      `/employee/${row.employee_id}`
    );

  };


  // ==========================================
  // RIGHT CLICK
  // ==========================================

  const handleRightClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting) {
      return;
    }

    onContextMenu(
      event,
      row
    );

  };


  // ==========================================
  // DELETE BUTTON
  // ==========================================

  const handleDeleteClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting) {
      return;
    }

    onDelete(row);

  };


  return (

    <tr
      className={
        "employee-row" +
        (row.is_currently_suspended ? " employee-row-suspended" : "") +
        (isDeleting ? " employee-row-deleting" : "")
      }
      onClick={handleRowClick}
      onContextMenu={handleRightClick}
      aria-busy={isDeleting}
    >

      {/* ========================================
          EMPLOYEE DATA
      ======================================== */}

      {columns.map((column) => (

        <td
          key={`${row.employee_id}-${column.key}`}
        >

          {column.render
            ? column.render(row)
            : row[column.key]}

        </td>

      ))}


      {/* ========================================
          DELETE ACTION
      ======================================== */}

      <td className="employee-action-cell">

        <button
          type="button"
          className="employee-delete-btn"
          title={
            isDeleting
              ? "Deleting…"
              : "Delete employee"
          }

          disabled={isDeleting}

          onClick={
            handleDeleteClick
          }

          onContextMenu={(event) =>
            event.stopPropagation()
          }
        >

          <Trash2 size={16} />

        </button>

      </td>

    </tr>

  );
}