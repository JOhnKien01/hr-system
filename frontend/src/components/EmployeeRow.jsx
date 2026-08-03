import { useNavigate } from "react-router-dom";

export default function EmployeeRow({ row, columns }) {
  const navigate = useNavigate();

  const handleRowClick = () => {
    navigate(`/employee/${row.employee_id}`);
  };

  return (
    <tr onClick={handleRowClick} style={{ cursor: "pointer" }}>
      {columns.map((column) => (
        <td key={`${row.employee_id}-${column.key}`}>
          {column.render ? column.render(row) : row[column.key]}
        </td>
      ))}
    </tr>
  );
}