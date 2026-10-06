import { Archive, Eye, FileText, RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { formatDisplayDate } from "../utils/date";

import EmptyState from "./EmptyState";
import LoadStateMessage from "./LoadStateMessage";

import "../styles/components/Sorting.css";

import "../styles/components/ContractServiceTable.css";

export default function ContractServiceTable({
    data = [],
    loading = false,
    loadingMessage = "Loading records...",
    emptyMessage = "No Contract of Service records found.",
    onDelete,
    variant = "default",
    onRestore,
    sortConfig = null,
    onSort,
}) {
    const navigate = useNavigate();

    const isArchive = variant === "archive";
    const isTrash = variant === "trash";
    const sortingEnabled = typeof onSort === "function";

    const emptyIcon = isTrash ? Trash2 : isArchive ? Archive : FileText;

    const renderHeader = (label, key, extraClassName = "") => {
        const isSorted = sortConfig?.key === key;
        const isSortable = sortingEnabled;
        const sortDir = isSorted ? sortConfig.direction : null;

        return (
            <th
                className={
                    isSortable
                        ? `employee-th-sortable${isSorted ? " employee-th-sorted" : ""}${extraClassName ? ` ${extraClassName}` : ""}`
                        : extraClassName || undefined
                }
                {...(isSortable
                    ? {
                          onClick: () => onSort(key),
                          role: "button",
                          tabIndex: 0,
                          "aria-sort": isSorted
                              ? sortDir === "asc"
                                  ? "ascending"
                                  : "descending"
                              : "none",
                          onKeyDown: (event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  onSort(key);
                              }
                          },
                      }
                    : {})}
            >
                <span className="employee-th-content">
                    <span className="employee-th-label">{label}</span>
                </span>
            </th>
        );
    };

    // =====================================================
    // OPEN CONTRACT PROFILE
    //
    // Archive rows carry only a snapshot of the record, so
    // they don't navigate to the profile page.
    // =====================================================

    const handleViewProfile = (employee) => {
        if (isArchive || isTrash) return;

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
    // LOADING
    // =====================================================

    const handleRestoreClick = (employee) => {
        if (!isArchive && !isTrash) return;

        onRestore?.(employee);
    };

    // =====================================================
    // LOADING
    // =====================================================

    if (loading) {
        return (
            <div className="contract-service-table-wrapper">
                <LoadStateMessage
                    variant="loading"
                    title={loadingMessage}
                />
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
                            : isTrash
                              ? "contract-service-table contract-service-table-trash"
                              : "contract-service-table"
                    }
                >

                    <thead>
                        <tr>

                            {renderHeader("Full Name", "full_name")}

                            {!isArchive && !isTrash && (
                                renderHeader("Sex", "sex")
                            )}

                            {!isArchive && !isTrash && (
                                renderHeader("Civil Status", "civil_status")
                            )}

                            {(isArchive || isTrash) && (
                                renderHeader("Contract Type", "employment_status_name")
                            )}

                            {renderHeader("Date Hired", "engagement_date")}

                            {(isArchive || isTrash) && (
                                renderHeader("Date of Separation", "separation_date")
                            )}

                            {!isArchive && !isTrash && (
                                renderHeader("Employment Status", "employment_status_name")
                            )}

                            {(isArchive || isTrash) && (
                                renderHeader(
                                    isTrash ? "Date Trashed" : "Date Archived",
                                    isTrash ? "trashed_at" : "archived_at",
                                    "archive-column-header",
                                )
                            )}

                            <th>

                            </th>

                        </tr>
                    </thead>

                    <tbody>

    {data.length ? data.map((employee) => (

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


            {!isArchive && !isTrash && (
                <td>
                    {employee.sex || "—"}
                </td>
            )}


            {!isArchive && !isTrash && (
                <td>
                    {employee.civil_status || "—"}
                </td>
            )}


            {(isArchive || isTrash) && (
                <td>
                    <span
                        className={`contract-service-status contract-type-${
                            employee.employment_status_name
                                ?.toLowerCase()
                                .replace(/\s+/g, "-") || ""
                        }`}
                    >
                        {employee.employment_status_name || "—"}
                    </span>
                </td>
            )}


            <td>
                {formatDisplayDate(employee.engagement_date) || "—"}
            </td>


            {(isArchive || isTrash) && (
                <td>
                    {formatDisplayDate(employee.separation_date) || "—"}
                </td>
            )}


            {!isArchive && !isTrash && (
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


            {(isArchive || isTrash) && (
                <td>
                    {formatDisplayDate(
                        isTrash
                            ? employee.trashed_at || employee.deleted_at
                            : employee.archived_at,
                    ) || "—"}
                </td>
            )}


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


                    {isArchive || isTrash ? (
                        <>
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

                            {isTrash && (
                                <button
                                    type="button"
                                    className="contract-service-delete-button"
                                    title="Delete forever"
                                    onClick={() =>
                                        onDelete?.(employee)
                                    }
                                >
                                    <Trash2 size={17} />
                                </button>
                            )}
                        </>
                    ) : (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Move to Trash Bin"
                            onClick={() =>
                                onDelete?.(employee)
                            }
                        >
                            <Trash2 size={17} />
                        </button>
                    )}

                </div>

            </td>

        </tr>

    )) : (
        <tr>
            <td colSpan={6} className="no-data">
                <EmptyState
                    icon={emptyIcon}
                    title={emptyMessage}
                />
            </td>
        </tr>
    )}

</tbody>

                </table>

            </div>

        </div>
    );
}
