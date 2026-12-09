import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/components/RestoreConflictDialog.css";

// Reusable validation dialog for rejected restorations. Reuses the
// ConfirmDialog overlay/modal shell and styling; adds a details list for the
// structured plantilla-conflict data the backend returns on a 409.
//
// props:
//   open     boolean
//   title    heading ("Unable to Restore Personnel", or "Restore Failed"
//            for unrelated errors)
//   message  main explanation (backend message or fallback)
//   details  [{ label, value }] — hidden rows whose value is missing;
//            omitted entirely when the array is empty
//   note     small-print additional information
//   onClose  dismissal (button, Escape, or overlay click)
export default function RestoreConflictDialog({
  open,
  title = "Unable to Restore Personnel",
  message,
  details = [],
  note,
  onClose,
}) {
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    // Autofocus the dismissal action so keyboard users can close immediately.
    const timer = setTimeout(() => closeRef.current?.focus(), 0);
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const rows = details.filter((d) => d && d.value);

  return createPortal(
    <div className="confirm-overlay" onMouseDown={onClose}>
      <div
        className="confirm-modal restore-conflict-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="restore-conflict-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-heading">
          <span className="confirm-icon danger">
            <AlertTriangle size={18} />
          </span>
          <h3 id="restore-conflict-title" className="confirm-title">
            {title}
          </h3>
        </div>

        <p className="confirm-message restore-conflict-message">{message}</p>

        {rows.length > 0 && (
          <dl className="restore-conflict-details">
            {rows.map((row) => (
              <div key={row.label} className="restore-conflict-detail-row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {note && (
          <p className="restore-conflict-note">
            {note}
          </p>
        )}

        <div className="confirm-actions">
          <button
            ref={closeRef}
            type="button"
            className="confirm-primary-btn"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
