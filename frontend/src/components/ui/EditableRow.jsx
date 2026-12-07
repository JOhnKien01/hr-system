import { Pencil } from "lucide-react";

import "../../styles/components/EditableRow.css";

// One row inside an info card that can be edited in place.
//
// View mode:  label + value, with a small pencil button that only
//             appears while the row (or the card) is hovered.
// Edit mode:  the value column is replaced by the given editor
//             (input / combo / date picker / toggle) plus confirm
//             and cancel icon buttons.
//
// The row itself owns no state — the parent decides which row is
// active and renders `children` (the editor) for that row only.
export default function EditableRow({
  label,
  active = false,
  saving = false,
  pencilLabel,
  // When true, the row's own label is hidden while editing —
  // used by the Full Name row, whose editor brings its own
  // First/Middle/Last captions.
  hideLabelWhenEditing = false,
  onActivate,
  onConfirm,
  onCancel,
  onEditorKeyDown,
  // Historical (archived/trashed) profiles hide the pencil entirely so the
  // stored values cannot be changed from this view.
  readOnly = false,
  // Batch mode: hide the per-row confirm/cancel buttons (saving is handled
  // at the box level).
  hideActions = false,
  children,
}) {
  return (
    <div
      className={`info-row editable-row${active ? " editing" : ""}${
        active && hideLabelWhenEditing ? " no-label" : ""
      }`}
    >
      {(!active || !hideLabelWhenEditing) && (
        <span className="info-label">
          {label}
        </span>
      )}

      {active ? (
        <>
          <div className="editable-row-editor"
            onKeyDown={onEditorKeyDown}
          >
            {children}
          </div>

          {!hideActions && (
            <div className="editable-row-actions">
              <button
                type="button"
                className="editable-row-btn confirm"
                onClick={onConfirm}
                disabled={saving}
                aria-label={`Save ${label}`}
                title={`Save ${label}`}
              >
                ✓
              </button>

              <button
                type="button"
                className="editable-row-btn cancel"
                onClick={onCancel}
                disabled={saving}
                aria-label={`Cancel editing ${label}`}
                title={`Cancel editing ${label}`}
              >
                ✕
              </button>
            </div>
          )}
        </>
      ) : (
        <span className="info-value editable-row-value">
          <span className="editable-row-text">
            {children}
          </span>

          {!readOnly && (
            <button
              type="button"
              className="editable-row-pencil"
              onClick={onActivate}
              disabled={saving}
              aria-label={`Edit ${label}`}
              title={pencilLabel || `Edit ${label}`}
              tabIndex={-1}
            >
              <Pencil size={13} strokeWidth={2.2} />
            </button>
          )}
        </span>
      )}
    </div>
  );
}
