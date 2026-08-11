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
                                onClick={(event) =>
                                    handleRowClick(
                                        employee,
                                        event
                                    )
                                }
                            >

                                {/* CONTRACT NUMBER */}

                                <td>
                                    {employee.contract_no || "—"}
                                </td>


                                {/* NAME */}

                                <td>
                                    {employee.full_name || "—"}
                                </td>


                                {/* SEX */}

                                <td>
                                    {employee.sex || "—"}
                                </td>


                                {/* CIVIL STATUS */}

                                <td>
                                    {employee.civil_status || "—"}
                                </td>


                                {/* DATE OF BIRTH */}

                                <td>
                                    {employee.date_of_birth || "—"}
                                </td>


                                {/* CONTRACT START */}

                                <td>
                                    {employee.contract_start || "—"}
                                </td>


                                {/* CONTRACT END */}

                                <td>
                                    {employee.contract_end || "—"}
                                </td>


                                {/* STATUS */}

                                <td>

                                    <span
                                        className={`contract-service-status ${
                                            employee.employment_status_name
                                                ?.toLowerCase()
                                                .replace(/\s+/g, "-")
                                        }`}
                                    >
                                        {employee.employment_status_name ||
                                            "—"}
                                    </span>

                                </td>


                                {/* ACTION */}

                                <td>

                                    <div className="contract-service-table-actions">

                                        {/* VIEW */}

                                        <button
                                            type="button"
                                            className="contract-service-view-button"
                                            title="View Profile"
                                            onClick={(event) => {
                                                event.stopPropagation();

                                                handleViewProfile(
                                                    employee
                                                );
                                            }}
                                        >
                                            <Eye size={17} />
                                        </button>


                                        {/* DELETE */}

                                        <button
                                            type="button"
                                            className="contract-service-delete-button"
                                            title="Delete"
                                            onClick={(event) => {
                                                event.stopPropagation();

                                                onDelete?.(
                                                    employee.employee_id
                                                );
                                            }}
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