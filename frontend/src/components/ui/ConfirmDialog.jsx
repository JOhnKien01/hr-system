import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import { Archive, AlertTriangle, Info, RotateCcw, Trash2 } from "lucide-react";

import ConfirmCountdown from "./ConfirmCountdown";
import useConfirmCountdown from "../../hooks/useConfirmCountdown";
import "../../styles/components/ConfirmDialog.css";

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
  subject,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  busy = false,
  confirmDisabled = false,
  icon,
  // Extra class on the overlay, e.g. to place a lock-screen dialog above the
  // lock layer.
  overlayClassName = "",
  onConfirm,
  onCancel,
  // Optional extra content (e.g. a removal-reason textarea) rendered between
  // the message and the action buttons. Unused by every existing caller.
  children,
}) {
  const cancelRef = useRef(null);
  const modalRef = useRef(null);
  const countdownReady = useConfirmCountdown(open);

  const handleConfirm = () => {
    if (busy || !countdownReady) return;
    onConfirm?.();
  };

  // Focus once when the dialog opens. Prefer a caller-provided auto-focused
  // field (such as the suspension-removal reason), then fall back to Cancel.
  // This must not depend on callbacks: callers may pass inline handlers which
  // change identity after every keystroke and would otherwise steal focus.
  useEffect(() => {
    if (!open) return undefined;

    const initialFocusTarget =
      modalRef.current?.querySelector("[autofocus]") || cancelRef.current;
    initialFocusTarget?.focus?.();

    return undefined;
  }, [open]);

  // Escape acts as Cancel (suppressed while busy so an in-flight request
  // can't be dismissed mid-submission). This handler may be refreshed when
  // callbacks/state change, but it must never reset the user's current focus.
  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onCancel?.();
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const Icon = icon ?? ICON_BY_KIND[iconKindFor(danger, confirmLabel)];

  return createPortal(
    // Confirmation dialogs belong to the form they confirm and are fixed
    // Light Mode like the form itself.
    <div
      className={`confirm-overlay${overlayClassName ? ` ${overlayClassName}` : ""}`}
      onMouseDown={onCancel}
    >
      <div
        ref={modalRef}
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

        {subject && (
          <p className="confirm-subject">{subject}</p>
        )}

        {message && <p className="confirm-message">{message}</p>}

        <form onSubmit={(event) => event.preventDefault()}>
          {children}
        </form>

        <div className="confirm-actions">
          <button
            ref={cancelRef}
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
            onClick={handleConfirm}
            disabled={busy || !countdownReady || confirmDisabled}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>

        {!countdownReady && (
          <ConfirmCountdown
            accent={danger ? "var(--danger-color)" : "var(--primary-color)"}
          />
        )}
      </div>
    </div>,
    document.body
  );
}