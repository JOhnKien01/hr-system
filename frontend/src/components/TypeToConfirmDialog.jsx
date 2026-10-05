import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";

import "../styles/components/ArchiveConfirmDialog.css";

// Verification dialog for destructive actions (delete, bulk delete...).
// Modeled on ArchiveConfirmDialog and reusing its styles: the confirm button
// stays disabled until the user types the confirmation word, so a destructive
// action can't be triggered by a stray Enter or double-click.
export default function TypeToConfirmDialog({
  open,
  title = "Are you sure?",
  message,
  confirmWord = "delete",
  confirmLabel = "Delete",
  busyLabel = "Working…",
  icon: Icon = AlertTriangle,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const [typedValue, setTypedValue] = useState("");
  const inputRef = useRef(null);

  const isConfirmed = typedValue.trim().toLowerCase() === confirmWord;

  // Clear the typed word every time the dialog opens so a previous
  // confirmation can never carry over to the next one.
  useEffect(() => {
    if (open) {
      setTypedValue("");

      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 0);

      return () => clearTimeout(timer);
    }

    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) {
        onCancel?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const handleConfirm = () => {
    if (!isConfirmed || busy) return;
    onConfirm?.();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleConfirm();
    }
  };

  return createPortal(
    <div
      className="archive-overlay"
      onMouseDown={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="archive-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="type-to-confirm-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="archive-modal-header">
          <div className="archive-modal-heading">
            <span className="archive-modal-icon">
              <Icon size={20} />
            </span>

            <h3 id="type-to-confirm-title" className="archive-modal-title">
              {title}
            </h3>
          </div>

          <button
            type="button"
            className="archive-modal-close"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        <div className="archive-modal-body">
          {message && <p className="archive-modal-text">{message}</p>}

          <label className="archive-modal-prompt" htmlFor="type-to-confirm-input">
            Type <strong>{confirmWord}</strong> to continue
          </label>

          <input
            id="type-to-confirm-input"
            ref={inputRef}
            type="text"
            className="archive-modal-input"
            value={typedValue}
            onChange={(event) => setTypedValue(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={busy}
            autoComplete="off"
            spellCheck="false"
          />
        </div>

        <div className="archive-modal-actions">
          <button
            type="button"
            className="archive-modal-cancel"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>

          <button
            type="button"
            className="archive-modal-confirm"
            onClick={handleConfirm}
            disabled={!isConfirmed || busy}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
