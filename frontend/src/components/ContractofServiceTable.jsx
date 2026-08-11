import { Trash2 } from "lucide-react";
import "../styles/components/ContractServiceTable.css";

export default function ContractServiceTable({
  data = [],
  loading = false,
  emptyMessage = "No records found.",
  onDelete,
}) {
  if (loading) {
    return (
      <div className="contract-service-table-wrapper">
        <div className="contract-service-table-loading">
          Loading...
        </div>
      </div>
    );
  }

  return (
    <div className="contract-service-table-wrapper">

      <table className="contract-service-table">

        <thead>
          <tr>

            <th>Contract No.</th>

            <th>Name</th>

            <th>Sex</th>

            <th>Civil Status</th>

            <th>Date of Birth</th>

            <th>Place of Birth</th>

            <th>TIN ID</th>

            <th>GSIS ID</th>

            <th>PhilHealth ID</th>

            <th>Pag-IBIG ID</th>

            <th>Email</th>

            <th>Contact Number</th>

            <th>Contract Start</th>

            <th>Contract End</th>

            <th>Status</th>

            <th>Action</th>

          </tr>
        </thead>

        <tbody>

          {data.length === 0 ? (
            <tr>
              <td
                colSpan="16"
                className="contract-service-table-empty"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            data.map((contract) => (
              <tr key={contract.employee_id}>

                <td>
                  {contract.contract_no || "—"}
                </td>

                <td className="contract-service-name">
                  {contract.full_name || "—"}
                </td>

                <td>
                  {contract.sex || "—"}
                </td>

                <td>
                  {contract.civil_status || "—"}
                </td>

                <td>
                  {contract.date_of_birth || "—"}
                </td>

                <td>
                  {contract.place_of_birth || "—"}
                </td>

                <td>
                  {contract.tin_id || "—"}
                </td>

                <td>
                  {contract.gsis_id || "—"}
                </td>

                <td>
                  {contract.philhealth_id || "—"}
                </td>

                <td>
                  {contract.pagibig_id || "—"}
                </td>

                <td>
                  {contract.email || "—"}
                </td>

                <td>
                  {contract.contact_number || "—"}
                </td>

                <td>
                  {contract.contract_start || "—"}
                </td>

                <td>
                  {contract.contract_end || "—"}
                </td>

                <td>
                  <span
                    className={`contract-service-status ${
                      contract.employment_status_name
                        ?.toLowerCase()
                        .replace(/\s+/g, "-")
                    }`}
                  >
                    {contract.employment_status_name || "—"}
                  </span>
                </td>

                <td>
                  <button
                    type="button"
                    className="contract-service-delete"
                    title="Delete"
                    onClick={() =>
                      onDelete?.(contract.employee_id)
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </td>

              </tr>
            ))
          )}

        </tbody>

      </table>

    </div>
  );
}