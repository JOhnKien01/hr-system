import { Eye, RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { formatDisplayDate } from "../utils/date";

import "../styles/components/ContractServiceTable.css";

export default function ContractServiceTable({
    data = [],
    loading = false,
    emptyMessage = "No Contract of Service records found.",
    onDelete,
    variant = "default",
    onRestore,
}) {
    const navigate = useNavigate();

    const isArchive = variant === "archive";

    // =====================================================
    // OPEN CONTRACT PROFILE
    //
    // Archive rows carry only a snapshot of the record, so
    // they don't navigate to the profile page.
    // =====================================================

    const handleViewProfile = (employee) => {
        if (isArchive) return;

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
    // RESTORE (archive variant)
    // =====================================================

    const handleRestoreClick = (employee) => {
        if (!isArchive) return;

        onRestore?.(employee);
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

                <table
                    className={
                        isArchive
                            ? "contract-service-table contract-service-table-archive"
                            : "contract-service-table"
                    }
                >

                    <thead>
                        <tr>

                            <th>
                                Full Name
                            </th>

                            {!isArchive && (
                                <th>
                                    Sex
                                </th>
                            )}

                            {!isArchive && (
                                <th>
                                    Civil Status
                                </th>
                            )}

                            {isArchive && (
                                <th>
                                    Contract Type
                                </th>
                            )}

                            <th>
                                Date Hired
                            </th>

                            <th>
                                Date of Separation
                            </th>

                            {!isArchive && (
                                <th>
                                    Employment Status
                                </th>
                            )}

                            <th className="archive-column-header">
                                Date Archived
                            </th>

                            <th>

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
            className={
                isArchive
                    ? "contract-service-clickable-row contract-service-archive-row"
                    : "contract-service-clickable-row"
            }
        >



            <td>
                {employee.full_name || "—"}
            </td>


            {!isArchive && (
                <td>
                    {employee.sex || "—"}
                </td>
            )}


            {!isArchive && (
                <td>
                    {employee.civil_status || "—"}
                </td>
            )}


            {isArchive && (
                <td>
                    {employee.employment_status_name || "—"}
                </td>
            )}


            <td>
                {employee.engagement_date || "—"}
            </td>


            <td>
                {employee.separation_date || "—"}
            </td>


            {!isArchive && (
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
                )}


            <td>
                {formatDisplayDate(employee.archived_at) || "—"}
            </td>


            <td>

                <div
                    className="contract-service-table-actions"
                    onClick={(event) =>
                        event.stopPropagation()
                    }
                >

                    {!isArchive && (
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
                    )}


                    {isArchive ? (
                        <button
                            type="button"
                            className="archive-restore-btn"
                            title="Restore record"
                            onClick={() =>
                                handleRestoreClick(employee)
                            }
                        >
                            <RotateCcw size={15} />
                            <span>Restore</span>
                        </button>
                    ) : (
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
                    )}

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
