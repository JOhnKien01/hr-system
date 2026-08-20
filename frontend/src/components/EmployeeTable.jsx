import { useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

import EmployeeRow from "./EmployeeRow";


export default function EmployeeTable({
  columns = [],
  data = [],
  loading = false,
  emptyMessage = "No employee records found.",
  onDelete,
  deletingIds,
}) {

  const navigate = useNavigate();


  const [
    contextMenu,
    setContextMenu,
  ] = useState(null);


  const contextMenuRef =
    useRef(null);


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


    const employeeName =
      employee.full_name ||
      employee.name ||
      employee.plantilla_item_no ||
      "this employee";


    const confirmed =
      window.confirm(
        `Are you sure you want to delete ${employeeName}?`
      );


    if (!confirmed) {
      return;
    }


    onDelete?.(
      employee.employee_id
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

      <div className="employees-table-container">

        <div className="employees-table-wrapper">

          <table className="employees-table">

            <colgroup>
              <col className="col-plantilla" />
              <col className="col-position" />
              <col className="col-name" />
              <col className="col-opunit" />
              <col className="col-place" />
              <col className="col-sex" />
              <col className="col-date" />
              <col className="col-status" />
              <col className="col-action" />
            </colgroup>

            {/* ==================================
                TABLE HEADER
            ================================== */}

            <thead>

              <tr>

                {columns.map((column) => (

                  <th key={column.key}>
                    {column.label}
                  </th>

                ))}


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
                      columns.length + 1
                    }
                    className="no-data"
                  >
                    Loading employees...
                  </td>

                </tr>

              ) : data.length > 0 ? (

                data.map((row) => (

                  <EmployeeRow
                    key={
                      row.employee_id
                    }

                    row={row}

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
                  />

                ))

              ) : (

                <tr>

                  <td
                    colSpan={
                      columns.length + 1
                    }
                    className="no-data"
                  >
                    {emptyMessage}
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


          {/* DIVIDER */}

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