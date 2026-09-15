import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";


export default function EmployeeRow({
  row,
  columns,
  onContextMenu,
  onDelete,
  isDeleting = false,
  isSelected = false,
  onToggleSelect,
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


  // ==========================================
  // SELECT CHECKBOX
  //
  // Lives in its own cell so clicking it never
  // opens the profile — the cell stops the click
  // before the row handler sees it.
  // ==========================================

  const handleSelectClick = (event) => {

    event.stopPropagation();

  };


  const handleSelectChange = () => {

    if (isDeleting) {
      return;
    }

    onToggleSelect?.(row.employee_id);

  };


  return (

    <tr
      className={
        "employee-row" +
        (row.is_currently_suspended ? " employee-row-suspended" : "") +
        (isDeleting ? " employee-row-deleting" : "") +
        (isSelected ? " employee-row-selected" : "")
      }
      onClick={handleRowClick}
      onContextMenu={handleRightClick}
      aria-busy={isDeleting}
      aria-selected={isSelected}
    >

      {/* ========================================
          SELECT
      ======================================== */}

      <td
        className="employee-select-cell"
        onClick={handleSelectClick}
        onContextMenu={(event) => event.stopPropagation()}
      >

        <input
          type="checkbox"
          className="employee-checkbox"
          checked={isSelected}
          disabled={isDeleting}
          onChange={handleSelectChange}
          aria-label={`Select ${row.full_name || "employee"}`}
        />

      </td>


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
              ? "Archiving…"
              : "Archive employee"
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