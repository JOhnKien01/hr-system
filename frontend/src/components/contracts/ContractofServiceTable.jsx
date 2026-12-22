import { Archive, CheckSquare, FileText, RotateCcw, Trash2 } from "lucide-react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";

import NotSpecified from "../ui/NotSpecified";
import { formatDisplayDate, formatInstantDate } from "../../utils/date";
import {
    formatEmployeeName,
    formatEmployeeNameByLastName,
} from "../../utils/display";
import {
  getContractExpiration,
  philippineToday,
} from "../../utils/contractExpiration";

import TagDots from "../tags/TagDots";
import useContextMenuDismiss from "../../hooks/useContextMenuDismiss";
import EmptyState from "../ui/EmptyState";
import LoadStateMessage from "../ui/LoadStateMessage";
import CheckboxCheckIcon from "../ui/CheckboxCheckIcon";

import "../../styles/components/Sorting.css";

import "../../styles/components/ContractServiceTable.css";

// Check icon for selected checkbox: shared with the Employee and Service
// Record tables so the check mark always renders inside the circle.
export { CheckboxCheckIcon };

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
    today = philippineToday(),
    hasMore = false,
    onLoadMore = null,
    loadingMore = false,
    listState = null,
    canViewTags = false,
    canAssignTags = false,
    onTagOpen,
}) {
    const navigate = useNavigate();
    const location = useLocation();

    const isArchive = variant === "archive";
    const isTrash = variant === "trash";
    const sortingEnabled = typeof onSort === "function";

    const [contextMenu, setContextMenu] = useState(null);
    const contextMenuRef = useRef(null);

    useContextMenuDismiss(Boolean(contextMenu), contextMenuRef, () =>
        setContextMenu(null),
    );

    const handleContextMenu = (event, employee) => {
        event.preventDefault();
        event.stopPropagation();
        setContextMenu({ employee, x: event.clientX, y: event.clientY });
    };

    useEffect(() => {
        if (!contextMenu) return undefined;
        const handleOutside = () => setContextMenu(null);
        const handleScroll = () => setContextMenu(null);
        const handleKey = (event) => {
            if (event.key === "Escape") setContextMenu(null);
        };
        document.addEventListener("click", handleOutside);
        document.addEventListener("contextmenu", handleOutside);
        window.addEventListener("scroll", handleScroll, true);
        document.addEventListener("keydown", handleKey);
        return () => {
            document.removeEventListener("click", handleOutside);
            document.removeEventListener("contextmenu", handleOutside);
            window.removeEventListener("scroll", handleScroll, true);
            document.removeEventListener("keydown", handleKey);
        };
    }, [contextMenu]);

    const emptyIcon = isTrash ? Trash2 : isArchive ? Archive : FileText;

    // =====================================================
    // CONTRACT EXPIRATION
    //
    // Only the ACTIVE list warns: an archived or trashed record is already
    // out of the active list, so its end date is informational there and is
    // shown by the existing "Date of Separation" column instead.
    // =====================================================

    const expirationOf = (employee) =>
        isArchive || isTrash
            ? { status: "none", days: null, label: "" }
            : getContractExpiration(employee.separation_date, today);

    // The shown name follows the active name sort, exactly like the Plantilla
    // Employees table: sorting by last name puts the surname first.
    const displayName = (employee) =>
        sortConfig?.key === "last_name"
            ? formatEmployeeNameByLastName(employee)
            : formatEmployeeName(employee);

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

    const tableScrollRef = useRef(null);
    const loadMoreSentinelRef = useRef(null);
    const loadingMoreRef = useRef(false);

    useEffect(() => {
        loadingMoreRef.current = false;
    }, [data.length, hasMore]);

    useEffect(() => {
        if (!hasMore || typeof onLoadMore !== "function") return;
        const root = tableScrollRef.current;
        const target = loadMoreSentinelRef.current;
        if (!root || !target || typeof IntersectionObserver === "undefined") return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting) && !loadingMoreRef.current) {
                    loadingMoreRef.current = true;
                    onLoadMore();
                }
            },
            { root, rootMargin: "0px 0px 120px 0px", threshold: 0 },
        );

        observer.observe(target);
        return () => observer.disconnect();
    }, [hasMore, onLoadMore, data.length]);

    // Column count for the empty-state cell — mirrors the header above it so
    // it stays right when a column is added or hidden.
    const columnCount =
        (showSelection ? 1 : 0) +
        1 + // Employee Name
        (isArchive || isTrash ? 1 : 2) + // Contract Type | Sex + Position Title
        1 + // Date Hired
        (isArchive || isTrash ? 2 : 1) + // Date of Separation + state date | End of Contract
  (isArchive || isTrash ? 0 : 1) + // Employment Status (active only)
  (!isArchive && !isTrash && canViewTags ? 1 : 0) + // Tags (active only)
  1; // Action

    // =====================================================
    // OPEN CONTRACT PROFILE
    //
    // Archived/trashed contract rows open the existing contract profile,
    // which already loads the stored record by id (read-only in the UI).
    // =====================================================

    const handleViewProfile = (employee) => {
        // The active list, Archive and Trash Bin share this profile route, so
        // tag the origin for the sidebar's parent-section highlight.
        const originSection = isTrash ? "trash-bin" : isArchive ? "archive" : "";
        // The profile uses this to send Back to the section the row came from.
        // The active list also keeps its current query string (search/filters).
        const returnTo = isTrash
            ? "/trash-bin"
            : isArchive
                ? "/archive"
                : `/contract-of-service${location.search}`;
        navigate(
            `/contract-of-service/profile/${employee.employee_id}${
                originSection ? `?from=${originSection}` : ""
            }`,
            {
                state: {
                    employee,
                    returnTo,
                    listState,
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
            <div className="contract-service-table-wrapper contract-service-table-loading">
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
        <>
        <div className="contract-service-table-wrapper">

            <div className="contract-service-table-scroll" ref={tableScrollRef}>

                <table
                    className={
                        (isArchive
                            ? "contract-service-table contract-service-table-archive"
                            : isTrash
                              ? "contract-service-table contract-service-table-trash"
                              : "contract-service-table") +
                        (selectedIds?.size ? " has-selection" : "")
                    }
                >

                    <colgroup>
                        {showSelection && <col className="col-select" />}
                        {!isArchive && !isTrash && canViewTags && <col className="col-tags" />}
                        <col className="col-name" />
                        {!isArchive && !isTrash && <col className="col-position" />}
                        {(isArchive || isTrash) && <col className="col-type" />}
                        <col className="col-date" />
                        <col className="col-sep" />
                        {!isArchive && !isTrash && <col className="col-sex" />}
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

                            {!isArchive && !isTrash && canViewTags && (
                                <th className="contract-tags-header">
                                    <span className="employee-th-content">
                                        <span className="employee-th-label">Tags</span>
                                    </span>
                                </th>
                            )}

                            {/* Sorted through the name modes (no separate
                                full-name sort). Same header order as the
                                Plantilla Employees table: tags first, then
                                name, position and dates, with Sex right
                                before status. */}
                            {renderHeader("Employee Name", "last_name")}

                            {!isArchive && !isTrash && (
                                renderHeader("Position Title", "position")
                            )}

                            {(isArchive || isTrash) && (
                                renderHeader("Contract Type", "employment_status_name")
                            )}

                            {renderHeader("Date Hired", "engagement_date")}

                            {(isArchive || isTrash) && (
                                renderHeader("Date of Separation", "separation_date")
                            )}

                            {!isArchive && !isTrash && (
                                renderHeader("End of Contract", "separation_date")
                            )}

                            {!isArchive && !isTrash && (
                                renderHeader("Sex", "sex")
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

        const expiration = expirationOf(employee);

        const expirationRowClass =
            expiration.status === "expired"
                ? " contract-row-expired"
                : expiration.label
                  ? " contract-row-expiring"
                  : "";

        return (

                <tr
                    key={employee.employee_id}
                    onContextMenu={(event) => handleContextMenu(event, employee)}
                onClick={() => handleRowClick(employee)}
                className={
                    "contract-service-row" +
                    (isSelected ? " employee-row-selected" : "") +
                    expirationRowClass +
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

                {!isArchive && !isTrash && canViewTags && (
                    <td className="contract-tags-cell">
                        <span
                            className="tag-cell-wrap"
                            onClick={(event) => event.stopPropagation()}
                            onContextMenu={(event) => event.stopPropagation()}
                        >
                            <TagDots
                                tags={employee.tags || []}
                                canAssign={canAssignTags}
                                recordLabel={employee.full_name || "contract"}
                                onOpen={(rect) => onTagOpen?.(employee, rect)}
                            />
                        </span>
                    </td>
                )}

                <td>
                    <button
                        type="button"
                        className="contract-service-name-button"
                        onClick={(event) => handleProfileClick(event, employee)}
                    >
                        {displayName(employee) || <NotSpecified />}
                    </button>
                </td>

                {/* Position Title comes from contract_information.position — the
                    same field the contract profile prints as "Position". Civil
                    status is a personnel column and must never be rendered
                    here. */}
                {!isArchive && !isTrash && (
                    <td>
                        {employee.position && String(employee.position).trim()
                            ? employee.position
                            : <NotSpecified />}
                    </td>
                )}

                {(isArchive || isTrash) && (
                    <td>
                        <span
                            className={`contract-service-status contract-type-${
                                employee.employment_status_name
                                    ?.toLowerCase()
                                    .replace(/\s+/g, "") || ""
                            }`}
                        >
                            {employee.employment_status_name ? (
                                employee.employment_status_name
                            ) : (
                                <NotSpecified />
                            )}
                        </span>
                    </td>
                )}


                <td>
                    {employee.engagement_date ? formatDisplayDate(employee.engagement_date) : <NotSpecified />}
                </td>

                {(isArchive || isTrash) && (
                    <td>
                        {employee.separation_date ? formatDisplayDate(employee.separation_date) : <NotSpecified />}
                    </td>
                )}

                {!isArchive && !isTrash && (
                    <td
                        className={
                            expiration.label
                                ? `contract-expiration-date ${expiration.status}`
                                : "contract-expiration-date"
                        }
                    >
                        {employee.separation_date
                            ? formatDisplayDate(employee.separation_date)
                            : <NotSpecified />}
                    </td>
                )}

                {/* Sex sits right before status, exactly like the Plantilla
                    Employees table, and renders as the same Male/Female pill. */}
                {!isArchive && !isTrash && (
                    <td>
                        {employee.sex ? (
                            <span
                                className={`employee-badge employee-badge-${employee.sex.toLowerCase()}`}
                            >
                                {employee.sex}
                            </span>
                        ) : (
                            <NotSpecified />
                        )}
                    </td>
                )}

                {!isArchive && !isTrash && (
                    <td>
                        <span
                            className={`contract-service-status contract-type-${
                                employee.employment_status_name
                                    ?.toLowerCase()
                                    .replace(/\s+/g, "") || ""
                            }`}
                        >
                            {employee.employment_status_name ? (
                                employee.employment_status_name
                            ) : (
                                <NotSpecified />
                            )}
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
                            <Trash2 size={14} strokeWidth={2.5} />
                            <span>Delete</span>
                        </button>
                    )}

                    {isArchive && (
                        <button
                            type="button"
                            className="contract-service-delete-button"
                            title="Move to Trash"
                            onClick={(event) => {
                                event.stopPropagation();
                                onDelete?.(employee);
                            }}
                        >
                            <Trash2 size={14} strokeWidth={2.5} />
                            <span>Delete</span>
                        </button>
                    )}

                </td>

            </tr>

        );

    }) : (
        <tr>
            <td colSpan={columnCount} className="no-data">
                <EmptyState
                    icon={emptyIcon}
                    title={emptyMessage}
                />
            </td>
        </tr>
    )}

                    </tbody>

                </table>

                {hasMore && typeof onLoadMore === "function" && (
                    <div ref={loadMoreSentinelRef} className="employees-load-more" aria-live="polite">
                        {loadingMore ? (
                            <>
                                <span className="employees-load-more-spinner" aria-hidden="true"></span>
                                <span>Loading more employees...</span>
                            </>
                        ) : (
                            <span className="employees-load-more-sentinel" aria-hidden="true"></span>
                        )}
                    </div>
                )}

            </div>

        </div>
        {contextMenu && createPortal(
            <div
                ref={contextMenuRef}
                className="employee-context-menu"
                role="menu"
                style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y }}
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.preventDefault()}
            >
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        const employee = contextMenu.employee;
                        setContextMenu(null);
                        handleViewProfile(employee);
                    }}
                >
                    <span className="context-menu-icon">↗</span>
                    <span>Open</span>
                </button>

                {typeof onToggleSelect === "function" && (
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                            const employee = contextMenu.employee;
                            setContextMenu(null);
                            onToggleSelect?.(employee.employee_id);
                        }}
                    >
                        <span className="context-menu-icon"><CheckSquare size={15} /></span>
                        <span>
                            {selectedIds?.has(contextMenu.employee?.employee_id)
                                ? "Deselect"
                                : "Select"}
                        </span>
                    </button>
                )}
                {!isArchive && !isTrash && onArchive && (
                    <>
                        <div className="context-menu-divider" />
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                const employee = contextMenu.employee;
                                setContextMenu(null);
                                onArchive(employee);
                            }}
                        >
                            <span className="context-menu-icon"><Archive size={15} /></span>
                            <span>Archive</span>
                        </button>
                    </>
                )}
                {(isArchive || isTrash) && onRestore && (
                    <>
                        <div className="context-menu-divider" />
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                const employee = contextMenu.employee;
                                setContextMenu(null);
                                handleRestoreClick(employee);
                            }}
                        >
                            <span className="context-menu-icon"><RotateCcw size={15} /></span>
                            <span>Restore</span>
                        </button>
                    </>
                )}
                <div className="context-menu-divider" />
                <button
                    type="button"
                    role="menuitem"
                    className="context-delete"
                    onClick={() => {
                        const employee = contextMenu.employee;
                        setContextMenu(null);
                        onDelete?.(employee);
                    }}
                >
                    <span className="context-menu-icon"><Trash2 size={15} /></span>
                    <span>Delete</span>
                </button>
            </div>,
            document.body,
        )}
        </>
    );
}
