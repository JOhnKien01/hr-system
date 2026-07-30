import { useNavigate } from "react-router-dom";

export default function EmployeeRow({ row, columns }) {
  const navigate = useNavigate();

  const handleRowClick = () => {
    navigate(`/employee/${row.itemNumber}`);
  };

  return (
    <tr onClick={handleRowClick} style={{ cursor: "pointer" }}>
      {columns.map((column) => (
        <td key={`${row.id ?? row.itemNumber}-${column.key}`}>
          {column.render ? column.render(row) : row[column.key]}
        </td>
      ))}
    </tr>
  );
}