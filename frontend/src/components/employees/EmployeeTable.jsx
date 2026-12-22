import { useNavigate, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Archive, Trash2, UserX, FileSignature, CheckSquare, ChevronLeft, ChevronRight } from "lucide-react";

import EmployeeRow, { CheckboxCheckIcon } from "./EmployeeRow";
import useContextMenuDismiss from "../../hooks/useContextMenuDismiss";

import "../../styles/components/Sorting.css";
import "../../styles/components/RecordAudit.css";
import EmptyState from "../ui/EmptyState";


function pageWindow(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current, current - 1, current + 1]);
  return [...pages]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
}

export default function EmployeeTable({
  columns = [],
  data = [],
  loading = false,
  emptyMessage = "No employee records found.",
  onDelete,
  deletingIds,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  variant = "default",
  onRestore,
  deleteLabel,
  onArchive,
  sortConfig = null,
  onSort,
  showSelection = false,
  onExport,
  // Archive/Trash employee tables show the state date inside the Previous
  // Assignment cell, so the separate date column is optional there.
  showStateDate = true,
  pagination = null,
  hasMore = false,
  onLoadMore = null,
  loadingMore = false,
}) {

  // Sorting is opt-in: only columns the page registered as sortable get
  // click behavior, and only when the page passed an onSort handler.
  const sortingEnabled = typeof onSort === "function";

  const handleHeaderClick = (column) => {
    if (!sortingEnabled || !column.sortable) return;
    onSort(column.key);
  };

  const isArchive = variant === "archive";
  const isTrash = variant === "trash";
  const variantDateKey = isTrash ? "trashed_at" : "archived_at";

  // Icon follows the table's context so a trashed list and an
  // archived list don't read as the same empty state.
  const emptyIcon = isTrash ? Trash2 : isArchive ? Archive : UserX;

  const navigate = useNavigate();
  const location = useLocation();

  // Shared profile route: tag the list the context-menu "Open" comes from so
  // the sidebar keeps Archive / Trash Bin highlighted.
  const originSection = isTrash ? "trash-bin" : isArchive ? "archive" : "";


  const [
    contextMenu,
    setContextMenu,
  ] = useState(null);


  const contextMenuRef =
    useRef(null);

  useContextMenuDismiss(Boolean(contextMenu), contextMenuRef, () =>
    setContextMenu(null),
  );


  const selectAllRef = useRef(null);

  const tableWrapperRef = useRef(null);
  const loadMoreSentinelRef = useRef(null);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    loadingMoreRef.current = false;
  }, [data.length, hasMore]);

  useEffect(() => {
    if (!hasMore || typeof onLoadMore !== "function") return;
    const root = tableWrapperRef.current;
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


  // ==========================================
  // SELECTION SUMMARY
  //
  // Based on the CURRENTLY VISIBLE rows, so the
  // header checkbox reflects what the user can
  // actually see after filtering.
  // ==========================================

  const selectableRows = data.filter(
    (row) => !deletingIds?.has(row.employee_id)
  );

  const selectedVisibleCount = selectableRows.filter(
    (row) => selectedIds?.has(row.employee_id)
  ).length;

  const allVisibleSelected =
    selectableRows.length > 0 &&
    selectedVisibleCount === selectableRows.length;

  const someVisibleSelected =
    selectedVisibleCount > 0 && !allVisibleSelected;


  useEffect(() => {

    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }

  }, [someVisibleSelected]);


  // ==========================================
  // RIGHT CLICK EMPLOYEE
  // ==========================================

  const handleContextMenu = (
    event,
    employee
  ) => {

    event.preventDefault();

    event.stopPropagation();


    /*
      Only one context menu exists.

      Right-clicking another employee
      replaces the previous employee menu.
    */

    setContextMenu({
      employee,
      x: event.clientX,
      y: event.clientY,
    });

  };


  // ==========================================
  // CLOSE CONTEXT MENU
  // ==========================================

  useEffect(() => {

    const handleOutsideClick = () => {

      setContextMenu(null);

    };


    const handleScroll = () => {

      setContextMenu(null);

    };


    document.addEventListener(
      "click",
      handleOutsideClick
    );


    document.addEventListener(
      "scroll",
      handleScroll,
      true
    );


    return () => {

      document.removeEventListener(
        "click",
        handleOutsideClick
      );


      document.removeEventListener(
        "scroll",
        handleScroll,
        true
      );

    };

  }, []);


  // ==========================================
  // DELETE EMPLOYEE
  // ==========================================

  const handleDelete = (
    employee
  ) => {

    if (!employee) {
      return;
    }


    // Already mid-delete (e.g. the confirm dialog was
    // somehow triggered twice, or a stale context menu
    // click) — ignore instead of firing a second request.
    if (
      deletingIds?.has(employee.employee_id)
    ) {
      return;
    }


    onDelete?.(
      employee
    );

  };


  // ==========================================
  // OPEN
  // ==========================================

  const handleOpen = () => {

    if (!contextMenu?.employee) {
      return;
    }


    const employeeId =
      contextMenu.employee.employee_id;


    setContextMenu(null);


    let returnTo = `/employees${location.search || ""}`;
    if (!location.search) {
      try {
        returnTo = sessionStorage.getItem("employees:listUrl") || "/employees";
      } catch {
        /* ignore */
      }
    }
    navigate(
      `/employee/${employeeId}${
        originSection ? `?from=${originSection}` : ""
      }`,
      { state: { returnTo } },
    );

};
  // SELECT FROM CONTEXT MENU
  // ==========================================

  const handleContextSelect = () => {

    const employee =
      contextMenu?.employee;


    setContextMenu(null);


    if (!employee) {
      return;
    }


    onToggleSelect?.(
      employee.employee_id
    );

  };


  // ==========================================
  // EXPORT FROM CONTEXT MENU
  // ==========================================

  const handleContextExport = () => {

    const employee =
      contextMenu?.employee;


    setContextMenu(null);


    if (!employee) {
      return;
    }


    onExport?.(
      employee
    );

  };


  // ==========================================
  // DELETE FROM CONTEXT MENU
  // ==========================================

  const handleContextDelete = () => {

    const employee =
      contextMenu?.employee;


    setContextMenu(null);


    handleDelete(employee);

  };


  // ==========================================
  // KEEP CONTEXT MENU INSIDE SCREEN
  // ==========================================

  useEffect(() => {

    if (
      !contextMenu ||
      !contextMenuRef.current
    ) {
      return;
    }


    const menu =
      contextMenuRef.current;


    const rect =
      menu.getBoundingClientRect();


    let x =
      contextMenu.x;


    let y =
      contextMenu.y;


    if (
      x + rect.width >
      window.innerWidth
    ) {

      x =
        window.innerWidth -
        rect.width -
        10;

    }


    if (
      y + rect.height >
      window.innerHeight
    ) {

      y =
        window.innerHeight -
        rect.height -
        10;

    }


    menu.style.left =
      `${Math.max(10, x)}px`;


    menu.style.top =
      `${Math.max(10, y)}px`;

  }, [contextMenu]);


  return (

    <>

      {/* ========================================
          TABLE
      ======================================== */}

      <div className={
        isArchive
          ? "employees-table-container archive-employees-container"
          : isTrash
            ? "employees-table-container trash-employees-container"
            : "employees-table-container"
      }>

        <div className="employees-table-wrapper" ref={tableWrapperRef}>

          <table className={(isArchive || isTrash ? "employees-table" : "employees-table employee-list-table") + (selectedIds?.size ? " has-selection" : "")}>

            <colgroup>
              {(showSelection || !isArchive) && <col className="col-select" />}
              {columns.map((column) => {
                const key = column.key;
                if (key === "plantilla_item_no") return <col key={key} className="col-plantilla" />;
                if (key === "position_title") return <col key={key} className="col-position" />;
                if (key === "full_name") return <col key={key} className="col-name" />;
                if (key === "operating_unit_name") return <col key={key} className="col-opunit" />;
                if (key === "place_name") return <col key={key} className="col-place" />;
                if (key === "sex") return <col key={key} className="col-sex" />;
                if (key === "plantilla_status") return <col key={key} className="col-assignment" />;
                if (key === "employment_status_name") return <col key={key} className="col-status" />;
                if (key === "tags") return <col key={key} className="col-tags" />;
                return <col key={key} />;
              })}
              {(isArchive || isTrash) && showStateDate && <col className="col-archived" />}
              <col className="col-action" />
            </colgroup>

            {/* ==================================
                TABLE HEADER
            ================================== */}
            <thead>

              <tr>

                {(showSelection || !isArchive) && (
                  <th className="employee-select-header">

                    <span className="employee-checkbox-wrap">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        className="employee-checkbox"

                        checked={allVisibleSelected}
                        disabled={selectableRows.length === 0}
                        onChange={() =>
                          onToggleSelectAll?.(
                            !allVisibleSelected
                          )
                        }
                        aria-label={
                          allVisibleSelected
                            ? "Clear selection"
                            : "Select all employees"
                        }
                        title={
                          allVisibleSelected
                            ? "Clear selection"
                            : "Select all"
                        }
                      />

                      {allVisibleSelected && <CheckboxCheckIcon />}
                    </span>

                  </th>
                )}

                {columns.map((column) => {
                  const isSortable = sortingEnabled && column.sortable;
                  const isSorted = sortConfig?.key === column.key;
                  const sortDir = isSorted ? sortConfig.direction : null;

                  // No arrow/icon here: the main "Sort by" control is the
                  // only sort control, and the active column is identified
                  // solely by a subtle highlight (employee-th-sorted).
                  // Headers stay clickable and keep aria-sort.
                  const isStatusCol = column.key === "employment_status_name";
                  const isSexCol = column.key === "sex";
                  const isAssignmentCol = column.key === "plantilla_status";
                  const isTagsCol = column.key === "tags";
                  return (
                    <th
                      key={column.key}
                      className={
                        (isSortable
                          ? "employee-th-sortable" +
                            (isSorted ? " employee-th-sorted" : "")
                          : undefined) +
                        (isStatusCol ? " employee-status-header" : "") +
                        (isSexCol ? " employee-sex-header" : "") +
                        (isAssignmentCol ? " employee-assignment-header" : "") +
                        (isTagsCol ? " employee-tags-header" : "")
                      }
                      {...(isSortable
                        ? {
                            onClick: () => handleHeaderClick(column),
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
                                handleHeaderClick(column);
                              }
                            },
                          }
                        : {})}
                    >
                      <span className="employee-th-content">
                        <span className="employee-th-label">{column.label}</span>
                      </span>
                    </th>
                  );
                })}

                {(isArchive || isTrash) && showStateDate && (
                  <th
                    className={
                      sortingEnabled && sortConfig?.key === variantDateKey
                        ? "employee-th-sortable employee-th-sorted employee-archived-header"
                        : sortingEnabled
                          ? "employee-th-sortable employee-archived-header"
                          : "employee-archived-header"
                    }
                    {...(sortingEnabled
                      ? {
                          onClick: () => handleHeaderClick({ key: variantDateKey, sortable: true }),
                          role: "button",
                          tabIndex: 0,
                          "aria-sort":
                            sortConfig?.key === variantDateKey
                              ? sortConfig.direction === "asc"
                                ? "ascending"
                                : "descending"
                              : "none",
                          onKeyDown: (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              handleHeaderClick({ key: variantDateKey, sortable: true });
                            }
                          },
                        }
                      : {})}
                  >
                    <span className="employee-th-content">
                      <span className="employee-th-label">
                        {isTrash ? "Date Trashed" : "Date Archived"}
                      </span>
                    </span>
                  </th>
                )}

                <th className="employee-action-header">
                </th>

              </tr>

            </thead>


            {/* ==================================
                TABLE BODY
            ================================== */}

            <tbody>

              {loading ? (

                <tr>

                  <td
                    colSpan={
                      columns.length + 2
                    }
                    className="no-data"
                  >
                    Loading employees...
                  </td>

                </tr>

              ) : data.length > 0 ? (

                data.map((row, index) => (

                  <EmployeeRow
                    key={
                      row.employee_id
                    }

                    row={row}

                    index={index}

                    columns={columns}

                    onContextMenu={
                      handleContextMenu
                    }

                    onDelete={
                      handleDelete
                    }

                    isDeleting={
                      deletingIds?.has(
                        row.employee_id
                      ) || false
                    }

                    isSelected={
                      selectedIds?.has(
                        row.employee_id
                      ) || false
                    }

                    onToggleSelect={
                      onToggleSelect
                    }

                    selectionMode={Boolean(selectedIds?.size)}

                    variant={variant}

                    onRestore={onRestore}

                    deleteLabel={deleteLabel}

                    onArchive={onArchive}

                    showSelection={showSelection}
                    showStateDate={showStateDate}
                  />

                ))

              ) : (

                <tr>

                  <td
                    colSpan={
                      columns.length + 2
                    }
                    className="empty-state-cell"
                  >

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

        {!onLoadMore && pagination && pagination.totalItems > 0 && (() => {
          const { page, totalPages, totalItems, pageSize, onPageChange } = pagination;
          const safePage = Math.min(Math.max(1, page), Math.max(1, totalPages));
          const start = (safePage - 1) * pageSize + 1;
          const end = Math.min(safePage * pageSize, totalItems);

          return (
            <div className="record-audit-pagination employees-table-pagination">
              <span>
                Showing {start}–{end} of {totalItems} employees
              </span>

              {totalPages > 1 && (
                <div className="record-audit-pages">
                  <button
                    type="button"
                    className="record-audit-page-btn"
                    onClick={() => onPageChange(safePage - 1)}
                    disabled={safePage === 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={15} />
                  </button>

                  {pageWindow(safePage, totalPages).map((pageNumber, index, pages) => (
                    <span className="record-audit-page-group" key={pageNumber}>
                      {index > 0 && pageNumber - pages[index - 1] > 1 && (
                        <span className="record-audit-page-ellipsis">…</span>
                      )}
                      <button
                        type="button"
                        className={`record-audit-page-btn${pageNumber === safePage ? " active" : ""}`}
                        onClick={() => onPageChange(pageNumber)}
                        aria-current={pageNumber === safePage ? "page" : undefined}
                      >
                        {pageNumber}
                      </button>
                    </span>
                  ))}

                  <button
                    type="button"
                    className="record-audit-page-btn"
                    onClick={() => onPageChange(safePage + 1)}
                    disabled={safePage === totalPages}
                    aria-label="Next page"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

      </div>


      {/* ========================================
          RIGHT CLICK MENU
      ======================================== */}

      {contextMenu && (

        <div
          ref={contextMenuRef}

          className="employee-context-menu"

          style={{
            position: "fixed",
            left: contextMenu.x,
            top: contextMenu.y,
          }}

          onClick={(event) =>
            event.stopPropagation()
          }

          onContextMenu={(event) =>
            event.preventDefault()
          }
        >

          {/* OPEN */}

          <button
            type="button"
            onClick={handleOpen}
          >

            <span className="context-menu-icon">
              ↗
            </span>

            <span>
              Open
            </span>

          </button>


          {/* SELECT */}

          <button
            type="button"
            onClick={handleContextSelect}
          >

            <span className="context-menu-icon">
              <CheckSquare size={15} />
            </span>

            <span>
              {selectedIds?.has(
                contextMenu.employee?.employee_id
              )
                ? "Deselect"
                : "Select"}
            </span>

          </button>


          {/* DIVIDER */}

          <div className="context-menu-divider" />


          {/* EXPORT PDF */}

          <button
            type="button"
            onClick={
              handleContextExport
            }
          >

            <span className="context-menu-icon">
              <FileSignature size={15} />
            </span>

            <span>
              Export PDF
            </span>

          </button>


          <div className="context-menu-divider" />


          {/* DELETE */}

          <button
            type="button"
            className="context-delete"
            onClick={
              handleContextDelete
            }
          >

            <span className="context-menu-icon">

              <Trash2 size={15} />

            </span>

            <span>
              Delete
            </span>

          </button>

        </div>

      )}

    </>

  );
}
