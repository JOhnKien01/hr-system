import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";

import "../styles/components/ArchiveConfirmDialog.css";

// Verification dialog for bulk delete-to-archive.
//
// Unlike ConfirmDialog, this one is deliberately harder to
// dismiss by accident: the confirm button stays disabled
// until the user types the confirm word, so a multi-record
// action can't be triggered by a stray Enter or double-click.
//
// Wording is configurable through props (title, bodyText,
// confirmWord, confirmLabel) so the same dialog can present
// the action as "Delete" while the behavior is "move to Archive".
export default function ArchiveConfirmDialog({
  open,
  count = 0,
  itemLabel = "employee record",
  itemLabelPlural = "employee records",
  title,
  bodyText,
  confirmWord = "archive",
  confirmLabel = "Archive",
  busyLabel = "Archiving…",
  icon: Icon = AlertTriangle,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const [typedValue, setTypedValue] = useState("");
  const inputRef = useRef(null);

  const label = count === 1 ? itemLabel : itemLabelPlural;

  const isConfirmed =
    typedValue.trim().toLowerCase() === confirmWord.toLowerCase();

  // Clear the typed word every time the dialog opens so a
  // previous confirmation can never carry over to the next one.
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
        aria-labelledby="archive-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        {/* =============================================
            HEADER
        ============================================= */}

        <div className="archive-modal-header">
          <div className="archive-modal-heading">
            <span className="archive-modal-icon">
              <Icon size={20} />
            </span>

            <h3 id="archive-dialog-title" className="archive-modal-title">
              {title ?? `Archive ${count} ${label}?`}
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

        {/* =============================================
            BODY
        ============================================= */}

        <div className="archive-modal-body">
          <p className="archive-modal-text">
            {bodyText ?? (
              <>
                You&apos;re about to archive {count} {label}. They will be
                removed from the active employee list along with their service
                and suspension records.
              </>
            )}
          </p>

          <p className="archive-modal-text">
            Deleted records are not gone — they are moved to the Archive page,
            where an administrator can restore them.
          </p>

          <label className="archive-modal-prompt" htmlFor="archive-confirm-input">
            Type <strong>{confirmWord}</strong> to continue
          </label>

          <input
            id="archive-confirm-input"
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

        {/* =============================================
            ACTIONS
        ============================================= */}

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
    document.body,
  );
}