import { useNavigate } from "react-router-dom";
import { RotateCcw, Trash2, Check, Archive } from "lucide-react";
import { formatInstantDate } from "../utils/date";

// Overlay icon rendered inside the row-select checkbox
// (the native input has appearance:none, so we draw the
// check mark ourselves with a lucide icon, not an SVG data-URI)
export function CheckboxCheckIcon() {
  return (
    <span className="checkbox-check-icon" aria-hidden="true">
      <Check size={10} strokeWidth={4} color="white" />
    </span>
  );
}

export default function EmployeeRow({
  row,
  index,
  columns,
  onContextMenu,
  onDelete,
  isDeleting = false,
  isSelected = false,
  onToggleSelect,
  variant = "default",
  onRestore,
  deleteLabel,
  onArchive,
  showSelection = false,
  selectionMode = false,
}) {

  const isArchive = variant === "archive";
  const isTrash = variant === "trash";

  const navigate = useNavigate();


  // ==========================================
  // OPEN EMPLOYEE PROFILE
  //
  // Archive rows carry only a snapshot of the record, so they
  // don't navigate to the profile page.
  // ==========================================

  const handleRowClick = () => {

    if (isDeleting) {
      return;
    }

    if (selectionMode && onToggleSelect) {
      onToggleSelect(row.employee_id);
      return;
    }

    if (isArchive || isTrash) {
      return;
    }

    navigate(
      `/employee/${row.employee_id}`
    );

  };

const handleProfileClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    navigate(`/employee/${row.employee_id}`);
  };


  // ==========================================
  // RIGHT CLICK
  // ==========================================

  const handleRightClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting || isArchive || isTrash) {
      return;
    }

    onContextMenu(
      event,
      row
    );

  };


  // ==========================================
  // DELETE BUTTON
  // ==========================================

  const handleDeleteClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting) {
      return;
    }

    onDelete(row);

  };


  // ==========================================
  // ARCHIVE BUTTON — moves the record to the
  // Archive (historical preservation), distinct
  // from Delete which goes to the Trash Bin.
  // ==========================================

  const handleArchiveClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting) {
      return;
    }

    onArchive?.(row);

  };


  // ==========================================
  // SELECT CHECKBOX
  //
  // Lives in its own cell so clicking it never
  // opens the profile — the cell stops the click
  // before the row handler sees it.
  // ==========================================

  const handleSelectClick = (event) => {

    event.stopPropagation();

  };


  const handleSelectChange = () => {

    if (isDeleting) {
      return;
    }

    onToggleSelect?.(row.employee_id);

  };


  // ==========================================
  // RESTORE BUTTON (archive variant)
  // ==========================================

  const handleRestoreClick = (event) => {

    event.preventDefault();

    event.stopPropagation();

    if (isDeleting) {
      return;
    }

    onRestore?.(row);

  };


  return (

    <tr
      className={
        "employee-row" +
        (row.is_currently_suspended ? " employee-row-suspended" : "") +
        (isDeleting ? " employee-row-deleting" : "") +
        (isSelected ? " employee-row-selected" : "")
      }
      onClick={handleRowClick}
      onContextMenu={handleRightClick}
      aria-busy={isDeleting}
      aria-selected={isSelected}
    >

      {/* ========================================
          SELECT — shown when showSelection is true (e.g. Archive page batch restore)
          or on default/trash variants
      ======================================== */}

      {(showSelection || !isArchive) && (
        <td
          className="employee-select-cell"
          onClick={handleSelectClick}
          onContextMenu={(event) => event.stopPropagation()}
        >

          <div className="employee-select-wrap">

            <span className="employee-checkbox-wrap">
              <input
                type="checkbox"
                className="employee-checkbox"
                checked={isSelected}
                disabled={isDeleting}
                onChange={handleSelectChange}
                aria-label={`Select ${row.full_name || "employee"}`}
              />

              {isSelected && <CheckboxCheckIcon />}
            </span>

            {/* Row number next to the checkbox,
                same pattern as the service record table */}
            <span className="employee-row-number">
              {index + 1}
            </span>

          </div>

        </td>
      )}


      {/* ========================================
          EMPLOYEE DATA
      ======================================== */}

{columns.map((column) => (

        <td
          key={`${row.employee_id}-${column.key}`}
          className={
            column.key === "employment_status_name"
              ? "employee-status-cell"
              : column.key === "sex"
              ? "employee-sex-cell"
              : undefined
          }
        >

          {column.key === "full_name" && !isArchive && !isTrash ? (
            <button
              type="button"
              className="employee-name-link"
              onClick={handleProfileClick}
            >
              {column.render ? column.render(row) : row[column.key]}
            </button>
          ) : column.render ? (
            column.render(row)
          ) : (
            row[column.key]
          )}

        </td>

      ))}


      {/* ========================================
          DATE ARCHIVED / DATE TRASHED

          Archive shows when the record was archived;
          Trash shows when it landed in the bin
          (trashed_at, falling back to deleted_at for
          rows deleted before the state system existed).
      ======================================== */}

      {(isArchive || isTrash) && (
        <td>
          {formatInstantDate(
            isTrash ? row.trashed_at || row.deleted_at : row.archived_at,
          ) || "—"}
        </td>
      )}

      {/* ========================================
          ACTION — Restore on the archive and trash
          tables; Archive + Delete everywhere else.
          On the trash table delete means "delete
          forever" (deleteLabel set by the page).
      ======================================== */}

      <td className="employee-action-cell">

        {isArchive || isTrash ? (
          <>
            <button
              type="button"
              className="archive-restore-btn"
              title="Restore record"

              disabled={isDeleting}

              onClick={handleRestoreClick}

              onContextMenu={(event) =>
                event.stopPropagation()
              }
            >
              <RotateCcw size={15} />
              <span>Restore</span>
            </button>

            {isTrash && (
              <button
                type="button"
                className="employee-trash-delete-btn"
                title="Delete forever"

                disabled={isDeleting}

                onClick={handleDeleteClick}

                onContextMenu={(event) =>
                  event.stopPropagation()
                }
              >
                <Trash2 size={17} strokeWidth={2.5} />
              </button>
            )}
            {isArchive && (
              <button
                type="button"
                className="employee-trash-delete-btn"
                title="Move to Trash"
                aria-label="Move to Trash"

                disabled={isDeleting}

                onClick={handleDeleteClick}

                onContextMenu={(event) =>
                  event.stopPropagation()
                }
              >
                <Trash2 size={17} strokeWidth={2.5} />
              </button>
            )}
          </>
        ) : (
          <>
            {/* Archive — preserve as historical data (not shown on the
                trash variant, where delete means "delete forever") */}
            {!deleteLabel && (
              <button
                type="button"
                className="employee-archive-btn"
                title={
                  isDeleting
                    ? "Working…"
                    : "Archive employee (keep as historical record)"
                }

                disabled={isDeleting}

                onClick={handleArchiveClick}

                onContextMenu={(event) =>
                  event.stopPropagation()
                }
              >
                <Archive size={16} />
              </button>
            )}

            {/* Delete — moves to the Trash Bin (or purges on the trash
                variant, where deleteLabel = "Delete forever") */}
            <button
              type="button"
              className="employee-delete-btn"
              title={
                isDeleting
                  ? "Working…"
                  : deleteLabel || "Move employee to Trash Bin"
              }

              disabled={isDeleting}

              onClick={
                handleDeleteClick
              }

              onContextMenu={(event) =>
                event.stopPropagation()
              }
            >
              <Trash2 size={16} />

            </button>
          </>
        )}

      </td>

    </tr>
  );
}
