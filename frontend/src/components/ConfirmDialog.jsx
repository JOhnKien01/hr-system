import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import { Archive, AlertTriangle, Info, RotateCcw, Trash2 } from "lucide-react";

import ConfirmCountdown from "./ConfirmCountdown";
import useConfirmCountdown from "../hooks/useConfirmCountdown";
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
  const cancelRef = useRef(null);
  const countdownReady = useConfirmCountdown(open);

  const handleConfirm = () => {
    if (busy || !countdownReady) return;
    onConfirm?.();
  };

  // Keyboard support: Escape acts as Cancel (suppressed while busy so an
  // in-flight request can't be dismissed mid-submission), and focus moves
  // to the Cancel button on open — the least destructive action — so Enter
  // can't accidentally fire the confirm and Tab starts from a sane spot.
  useEffect(() => {
    if (!open) return undefined;

    cancelRef.current?.focus?.();

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onCancel?.();
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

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
            disabled={busy || !countdownReady}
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