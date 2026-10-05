import { createPortal } from "react-dom";
import { Archive, AlertTriangle, Info, RotateCcw, Trash2 } from "lucide-react";
import "../styles/components/ConfirmDialog.css";

// Picks a badge icon from the action wording so every call site (Restore,
// Delete, Archive, Discard...) gets a meaningful glyph without each one
// having to import an icon. Call sites can still override with `icon`.
//
// Lookup tables live at module scope on purpose: resolving the component
// itself inside render trips react-hooks/static-components, so we resolve a
// plain kind string here and index the map with it.
const ICON_BY_KIND = {
  restore: RotateCcw,
  archive: Archive,
  trash: Trash2,
  warning: AlertTriangle,
  info: Info,
};

function iconKindFor(danger, confirmLabel) {
  const label = String(confirmLabel || "").toLowerCase();

  if (label.includes("restore") || label.includes("reinstate")) return "restore";
  if (label.includes("archive")) return "archive";
  if (
    label.includes("delete") ||
    label.includes("purge") ||
    label.includes("empty") ||
    label.includes("clear") ||
    label.includes("remove")
  ) {
    return "trash";
  }

  return danger ? "warning" : "info";
}

export default function ConfirmDialog({
  open,
  title = "Are you sure?",
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  busy = false,
  icon,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const Icon = icon ?? ICON_BY_KIND[iconKindFor(danger, confirmLabel)];

  return createPortal(
    <div className="confirm-overlay" onMouseDown={onCancel}>
      <div
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-heading">
          <span
            className={`confirm-icon${danger ? " danger" : " neutral"}`}
          >
            <Icon size={18} />
          </span>

          <h3 id="confirm-dialog-title" className="confirm-title">
            {title}
          </h3>
        </div>

        {message && <p className="confirm-message">{message}</p>}

        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-cancel-btn"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            className={danger ? "confirm-danger-btn" : "confirm-primary-btn"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}