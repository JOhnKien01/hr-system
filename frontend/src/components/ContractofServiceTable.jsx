import { Eye, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import "../styles/components/ContractServiceTable.css";

export default function ContractServiceTable({
    data = [],
    loading = false,
    emptyMessage = "No Contract of Service records found.",
    onDelete,
}) {
    const navigate = useNavigate();

    // =====================================================
    // OPEN CONTRACT PROFILE
    // =====================================================

    const handleViewProfile = (employee) => {
        navigate(
            `/contract-of-service/profile/${employee.employee_id}`,
            {
                state: {
                    employee,
                },
            }
        );
    };

    // =====================================================
    // ROW CLICK
    // =====================================================

    const handleRowClick = (employee, event) => {
        // Do not trigger the row click when clicking
        // an action button.
        if (
            event.target.closest(
                ".contract-service-table-actions"
            )
        ) {
            return;
        }

        handleViewProfile(employee);
    };

    // =====================================================
    // LOADING
    // =====================================================

    if (loading) {
        return (
            <div className="contract-service-table-wrapper">
                <div className="contract-service-table-loading">
                    Loading Contract of Service records...
                </div>
            </div>
        );
    }

    // =====================================================
    // EMPTY
    // =====================================================

    if (!data.length) {
        return (
            <div className="contract-service-table-wrapper">
                <div className="contract-service-table-empty">
                    {emptyMessage}
                </div>
            </div>
        );
    }

    // =====================================================
    // TABLE
    // =====================================================

    return (
        <div className="contract-service-table-wrapper">

            <div className="contract-service-table-scroll">

                <table className="contract-service-table">

                    <thead>
                        <tr>

                            <th>
                                Contract No.
                            </th>

                            <th>
                                Name
                            </th>

                            <th>
                                Sex
                            </th>

                            <th>
                                Civil Status
                            </th>

                            <th>
                                Date of Birth
                            </th>

                            <th>
                                Contract Start
                            </th>

                            <th>
                                Contract End
                            </th>

                            <th>
                                Status
                            </th>

                            <th>
                                Action
                            </th>

                        </tr>
                    </thead>

                    <tbody>

    {data.map((employee) => (

        <tr
            key={employee.employee_id}
            onClick={() =>
                handleViewProfile(employee)
            }
            className="contract-service-clickable-row"
        >

            <td>
                {employee.contract_no || "—"}
            </td>


            <td>
                {employee.full_name || "—"}
            </td>


            <td>
                {employee.sex || "—"}
            </td>


            <td>
                {employee.civil_status || "—"}
            </td>


            <td>
                {employee.date_of_birth || "—"}
            </td>


            <td>
                {employee.contract_start || "—"}
            </td>


            <td>
                {employee.contract_end || "—"}
            </td>


            <td>

                <span
                    className={`contract-service-status ${
                        employee.employment_status_name
                            ?.toLowerCase()
                            .replace(/\s+/g, "-")
                    }`}
                >
                    {employee.employment_status_name || "—"}
                </span>

            </td>


            <td>

                <div
                    className="contract-service-table-actions"
                    onClick={(event) =>
                        event.stopPropagation()
                    }
                >

                    <button
                        type="button"
                        className="contract-service-view-button"
                        title="View Profile"
                        onClick={() =>
                            handleViewProfile(employee)
                        }
                    >
                        <Eye size={17} />
                    </button>


                    <button
                        type="button"
                        className="contract-service-delete-button"
                        title="Delete"
                        onClick={() =>
                            onDelete?.(
                                employee.employee_id
                            )
                        }
                    >
                        <Trash2 size={17} />
                    </button>

                </div>

            </td>

        </tr>

    ))}

</tbody>

                </table>

            </div>

        </div>
    );
}