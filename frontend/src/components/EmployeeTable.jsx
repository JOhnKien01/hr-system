import EmployeeRow from "./EmployeeRow";

export default function EmployeeTable({
  columns = [],
  data = [],
  loading = false,
  emptyMessage = "No employee records found.",
}) {
  return (
    <div className="employees-table-wrapper">
      <table className="employees-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length || 1} className="no-data">
                Loading employees...
              </td>
            </tr>
          ) : data.length > 0 ? (
            data.map((row) => (
              <EmployeeRow
                key={row.id ?? row.itemNumber ?? row._id}
                row={row}
                columns={columns}
              />
            ))
          ) : (
            <tr>
              <td colSpan={columns.length || 1} className="no-data">
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}