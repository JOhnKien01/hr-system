import { useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Archive, Trash2, UserX, Download, FileSignature } from "lucide-react";

import EmployeeRow, { CheckboxCheckIcon } from "./EmployeeRow";

import "../styles/components/Sorting.css";
import EmptyState from "./EmptyState";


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


  const [
    contextMenu,
    setContextMenu,
  ] = useState(null);


  const contextMenuRef =
    useRef(null);


  const selectAllRef = useRef(null);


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


    navigate(
      `/employee/${employeeId}`
    );

  };


  // ==========================================
  // EDIT
  // ==========================================

  const handleEdit = () => {

    if (!contextMenu?.employee) {
      return;
    }


    const employeeId =
      contextMenu.employee.employee_id;


    setContextMenu(null);


    navigate(
      `/employee/${employeeId}/edit`
    );

  };


  // ==========================================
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

  const handleContextExport = (
    format
  ) => {

    const employee =
      contextMenu?.employee;


    setContextMenu(null);


    if (!employee) {
      return;
    }


    onExport?.(
      employee,
      format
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
          : "employees-table-container"
      }>

        <div className="employees-table-wrapper">

          <table className="employees-table">

            <colgroup>
              {(showSelection || !isArchive) && <col className="col-select" />}
              <col className="col-plantilla" />
              <col className="col-position" />
              <col className="col-name" />
              <col className="col-opunit" />
              <col className="col-place" />
              {!isArchive && !isTrash && <col className="col-sex" />}
              {!isArchive && !isTrash && <col className="col-date" />}
              {(isArchive || isTrash) && <col className="col-archived" />}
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
                  return (
                    <th
                      key={column.key}
                      className={
                        isSortable
                          ? "employee-th-sortable" +
                            (isSorted ? " employee-th-sorted" : "")
                          : undefined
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

                {(isArchive || isTrash) && (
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

        </div>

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


          {/* EDIT */}

          <button
            type="button"
            onClick={handleEdit}
          >

            <span className="context-menu-icon">
              ✎
            </span>

            <span>
              Edit
            </span>

          </button>


          {/* SELECT */}

          <button
            type="button"
            onClick={handleContextSelect}
          >

            <span className="context-menu-icon">
              ☑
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


          {/* EXPORT CSV */}

          <button
            type="button"
            onClick={() =>
              handleContextExport("csv")
            }
          >

            <span className="context-menu-icon">
              <Download size={15} />
            </span>

            <span>
              Export CSV
            </span>

          </button>


          {/* EXPORT PDF */}

          <button
            type="button"
            onClick={() =>
              handleContextExport("pdf")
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
