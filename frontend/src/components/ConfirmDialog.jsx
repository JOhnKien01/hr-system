import { createPortal } from "react-dom";
import "../styles/components/ConfirmDialog.css";

export default function ConfirmDialog({
  open,
  title = "Are you sure?",
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return createPortal(
    <div className="confirm-overlay" onMouseDown={onCancel}>
      <div
        className="confirm-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3 className="confirm-title">{title}</h3>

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