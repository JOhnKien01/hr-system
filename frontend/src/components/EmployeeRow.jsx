import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";


export default function EmployeeRow({
  row,
  columns,
  onContextMenu,
  onDelete,
}) {

  const navigate = useNavigate();


  // ==========================================
  // OPEN EMPLOYEE PROFILE
  // ==========================================

  const handleRowClick = () => {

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

    onDelete(row);

  };


  return (

    <tr
      className="employee-row"
      onClick={handleRowClick}
      onContextMenu={handleRightClick}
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
          title="Delete employee"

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