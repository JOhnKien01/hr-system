import { Archive, Check, Eye, FileText, RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { formatDisplayDate } from "../utils/date";

import EmptyState from "./EmptyState";
import LoadStateMessage from "./LoadStateMessage";

import "../styles/components/ContractServiceTable.css";

// Check icon for selected checkbox (matches EmployeeRow pattern)
function CheckboxCheckIcon() {
  return (
    <span className="checkbox-check-icon" aria-hidden="true">
      <Check size={10} strokeWidth={4} color="white" />
    </span>
  );
}

export default function ContractServiceTable({
    data = [],
    loading = false,
    loadingMessage = "Loading records...",
    emptyMessage = "No Contract of Service records found.",
    onDelete,
    variant = "default",
    onRestore,
    selectedIds,
    onToggleSelect,
    onToggleSelectAll,
}) {
    const navigate = useNavigate();

    const isArchive = variant === "archive";
    const isTrash = variant === "trash";

    const emptyIcon = isTrash ? Trash2 : isArchive ? Archive : FileText;

    // Selection state (only on default variant)
    const showSelection = !isArchive && !isTrash;
    const allVisibleSelected = showSelection && data.length > 0 && data.every((c) => selectedIds?.has(c.employee_id));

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

    const handleRestoreClick = (employee) => {
        if (!isArchive && !isTrash) return;

        onRestore?.(employee);
    };

    const handleSelectChange = (event, employeeId) => {
        event.stopPropagation();
        onToggleSelect?.(employeeId);
    };

    const handleSelectAll = (event) => {
        event.stopPropagation();
        onToggleSelectAll?.(!allVisibleSelected);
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
    // EMPTY
    // =====================================================

    if (!data.length) {
        return (
            <div className="contract-service-table-wrapper">
                <EmptyState
                    icon={emptyIcon}
                    title={emptyMessage}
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

                    <colgroup>
                        {showSelection && <col className="col-select" />}
                        <col className="col-name" />
                        {!isArchive && !isTrash && <col className="col-sex" />}
                        {!isArchive && !isTrash && <col className="col-civil" />}
                        {(isArchive || isTrash) && <col className="col-type" />}
                        <col className="col-date" />
                        {(isArchive || isTrash) && <col className="col-sep" />}
                        {!isArchive && !isTrash && <col className="col-status" />}
                        {(isArchive || isTrash) && <col className="col-archived" />}
                        <col className="col-action" />
                    </colgroup>

                    <thead>

                        <tr>

                            {showSelection && (
                                <th className="employee-select-header">

                                    <span className="employee-checkbox-wrap">
                                        <input
                                            type="checkbox"
                                            className="employee-checkbox"
                                            checked={allVisibleSelected}
                                            onChange={handleSelectAll}
                                            aria-label={allVisibleSelected ? "Deselect all" : "Select all"}
                                        />

                                        {allVisibleSelected && <CheckboxCheckIcon />}
                                    </span>

                                </th>
                            )}

                            <th>
                                Full Name
                            </th>

                            {!isArchive && !isTrash && (
                                <th>
                                    Sex
                                </th>
                            )}

                            {!isArchive && !isTrash && (
                                <th>
                                    Civil Status
                                </th>
                            )}

                            {(isArchive || isTrash) && (
                                <th>
                                    Contract Type
                                </th>
                            )}

                            <th>
                                Date Hired
                            </th>

                            {(isArchive || isTrash) && (
                                <th>
                                    Date of Separation
                                </th>
                            )}

                            {!isArchive && !isTrash && (
                                <th>
                                    Employment Status
                                </th>
                            )}

                            {(isArchive || isTrash) && (
                                <th className="archive-column-header">
                                    {isTrash ? "Date Trashed" : "Date Archived"}
                                </th>
                            )}

                            <th>

                            </th>

                        </tr>
                    </thead>

                    <tbody>

    {data.map((employee, index) => {

        const isSelected = selectedIds?.has(employee.employee_id);

        return (

            <tr
                key={employee.employee_id}
                onClick={() =>
                    handleViewProfile(employee)
                }
                className={
                    "contract-service-row" +
                    (isSelected ? " employee-row-selected" : "") +
                    (isArchive
                        ? " contract-service-archive-row"
                        : "")
                }
            >


                {showSelection && (
                    <td
                        className="employee-select-cell"
                        onClick={(e) => handleSelectChange(e, employee.employee_id)}
                        onContextMenu={(event) => event.stopPropagation()}
                    >

                        <div className="employee-select-wrap">

                            <span className="employee-checkbox-wrap">
                                <input
                                    type="checkbox"
                                    className="employee-checkbox"
                                    checked={isSelected}
                                    onChange={(e) => handleSelectChange(e, employee.employee_id)}
                                    aria-label={`Select ${employee.full_name || "contract"}`}
                                />

                                {isSelected && <CheckboxCheckIcon />}
                            </span>

                            {/* Row number next to the checkbox */}
                            <span className="employee-row-number">
                                {index + 1}
                            </span>

                        </div>

                    </td>
                )}

                <td>
                    {employee.full_name || "\u2014"}
                </td>

                {!isArchive && !isTrash && (
                    <td>
                        {employee.sex || "\u2014"}
                    </td>
                )}

                {!isArchive && !isTrash && (
                    <td>
                        {employee.civil_status || "\u2014"}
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
                            {employee.employment_status_name || "\u2014"}
                        </span>
                    </td>
                )}


                <td>
                    {employee.engagement_date ? formatDisplayDate(employee.engagement_date) : "\u2014"}
                </td>

                {(isArchive || isTrash) && (
                    <td>
                        {employee.separation_date ? formatDisplayDate(employee.separation_date) : "\u2014"}
                    </td>
                )}

                {!isArchive && !isTrash && (
                    <td>
                        {employee.employment_status_name || "\u2014"}
                    </td>
                )}

                {(isArchive || isTrash) && (
                    <td className="archive-date-col">
                        {isTrash
                            ? (employee.trashed_at || employee.deleted_at
                                ? formatDisplayDate(employee.trashed_at || employee.deleted_at)
                                : "\u2014")
                            : (employee.archived_at
                                ? formatDisplayDate(employee.archived_at)
                                : "\u2014")}
                    </td>
                )}

                <td className="contract-service-action-col">

                    {isArchive || isTrash ? (
                        <button
                            type="button"
                            className="contract-service-restore-button"
                            onClick={() => handleRestoreClick(employee)}
                            title="Restore"
                        >
                            <RotateCcw size={17} strokeWidth={2.5} />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Move to Trash Bin"
                            onClick={() => onDelete?.(employee)}
                        >
                            <Trash2 size={17} strokeWidth={2.5} />
                        </button>
                    )}

                    {isTrash && (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Delete forever"
                            onClick={() => onDelete?.(employee)}
                        >
                            <Trash2 size={17} strokeWidth={2.5} />
                        </button>
                    )}

                </td>

            </tr>

        );

    })}

                    </tbody>

                </table>

            </div>

        </div>
    );
}