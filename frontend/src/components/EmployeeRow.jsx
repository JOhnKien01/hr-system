export default function EmployeeRow({ row, columns }) {
  return (
    <tr>
      {columns.map((column) => (
        <td key={`${row.id ?? row.itemNumber}-${column.key}`}>
          {column.render ? column.render(row) : row[column.key]}
        </td>
      ))}
    </tr>
  );
}