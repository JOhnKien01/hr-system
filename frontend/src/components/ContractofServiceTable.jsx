import { Archive, Check, FileText, RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { formatDisplayDate, formatInstantDate } from "../utils/date";

import EmptyState from "./EmptyState";
import LoadStateMessage from "./LoadStateMessage";

import "../styles/components/Sorting.css";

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
    onArchive,
    sortConfig = null,
    onSort,
    selectedIds,
    onToggleSelect,
    onToggleSelectAll,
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
    const showSelection = true;
    const allVisibleSelected = data.length > 0 && data.every((c) => selectedIds?.has(c.employee_id));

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

    const handleRowClick = (employee) => {
        if (showSelection && selectedIds?.size && onToggleSelect) {
            onToggleSelect(employee.employee_id);
            return;
        }

        handleViewProfile(employee);
    };

    const handleProfileClick = (event, employee) => {
        event.preventDefault();
        event.stopPropagation();
        handleViewProfile(employee);
    };

    const handleRestoreClick = (employee) => {
        if (!isArchive && !isTrash) return;

        onRestore?.(employee);
    };

    const handleSelectChange = (event, employeeId) => {
        event.stopPropagation();
        onToggleSelect?.(employeeId);
    };

    const handleSelectCellClick = (event) => {
        event.stopPropagation();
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

    {data.length ? data.map((employee, index) => {

        const isSelected = selectedIds?.has(employee.employee_id);

        return (

                <tr
                    key={employee.employee_id}
                onClick={() => handleRowClick(employee)}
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
                        onClick={handleSelectCellClick}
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
                    {!isArchive && !isTrash ? (
                        <button
                            type="button"
                            className="contract-service-name-button"
                            onClick={(event) => handleProfileClick(event, employee)}
                        >
                            {employee.full_name || "\u2014"}
                        </button>
                    ) : (
                        employee.full_name || "\u2014"
                    )}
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

                {(isArchive || isTrash) && (
                    <td className="archive-date-col">
                        {isTrash
                            ? (employee.trashed_at || employee.deleted_at
                                ? formatInstantDate(employee.trashed_at || employee.deleted_at)
                                : "\u2014")
                            : (employee.archived_at
                                ? formatInstantDate(employee.archived_at)
                                : "\u2014")}
                    </td>
                )}

                <td className="contract-service-action-col">

                    {isArchive || isTrash ? (
                        <button
                            type="button"
                            className="contract-service-restore-button"
                            onClick={(event) => {
                                event.stopPropagation();
                                handleRestoreClick(employee);
                            }}
                            title="Restore"
                            >
                                <RotateCcw size={15} />
                                <span>Restore</span>
                            </button>
                    ) : (
                        <>
                            <button
                                type="button"
                                className="contract-service-archive-button"
                                title="Archive"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onArchive?.(employee);
                                }}
                            >
                                <Archive size={17} strokeWidth={2.5} />
                            </button>
                            <button
                                type="button"
                                className="contract-service-delete-button"
                                title="Move to Trash Bin"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onDelete?.(employee);
                                }}
                            >
                                <Trash2 size={17} strokeWidth={2.5} />
                            </button>
                        </>
                    )}

                    {isTrash && (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Delete forever"
                            onClick={(event) => {
                                event.stopPropagation();
                                onDelete?.(employee);
                            }}
                        >
                            <Trash2 size={17} strokeWidth={2.5} />
                        </button>
                    )}

                    {isArchive && (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Move to Trash"
                            aria-label="Move to Trash"
                            onClick={(event) => {
                                event.stopPropagation();
                                onDelete?.(employee);
                            }}
                        >
                            <Trash2 size={17} strokeWidth={2.5} />
                        </button>
                    )}

                </td>

            </tr>

        );

    }) : (
        <tr>
            <td colSpan={showSelection ? 7 : 6} className="no-data">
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
