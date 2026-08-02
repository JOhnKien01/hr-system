import "../styles/components/ServiceRecordTable.css";

export default function ServiceRecordTable({ records = [] }) {
  return (
    <div className="service-table-wrapper">
      <table className="service-table">
        <thead>
          <tr>
            <th colSpan="2">SERVICES
                <br />
                <br/>
                     <span className="table-subtitle">(Inclusive Dates)</span>
            </th>
            <th colSpan="3">RECORD OF APPOINTMENT</th>
            <th>OFFICE ENTITY/DIVISION</th>
            <th>L/V ABS</th>
            <th>SEPARATION</th>
          </tr>

          <tr>
            <th>From</th>
            <th>To</th>

            <th>Designation</th>
            <th>Status</th>
            <th>Salary</th>

            <th>Station / Place of Assignment</th>

            <th>W/O Pay</th>

            <th>Date / Cause</th>
          </tr>
        </thead>

        <tbody>
          {records.length === 0 ? (
            <tr>
              <td colSpan="8" className="empty-row">
                No service record available.
              </td>
            </tr>
          ) : (
            records.map((record, index) => (
              <tr key={index}>
                <td>{record.from}</td>
                <td>{record.to}</td>
                <td>{record.designation}</td>
                <td>{record.status}</td>
                <td>{record.salary}</td>
                <td>{record.station}</td>
                <td>{record.leaveWithoutPay}</td>
                <td>{record.separation}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}