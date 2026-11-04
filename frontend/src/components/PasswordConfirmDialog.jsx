import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader, Trash2, X } from "lucide-react";

import PasswordConfirmField from "./PasswordConfirmField";
import { createSubmitLock } from "../utils/submitLock";

import "../styles/components/TrashCleanupDialog.css";
import "../styles/components/PasswordConfirmDialog.css";

// Permanent-delete confirmation for the Trash Bin. The typed confirm word is
// gone: the user re-enters their account password, which the server verifies
// with the same bcrypt rule Account Settings uses, inside the purge request.
// A wrong password shows here and nothing is deleted.
//
// Reuses the Clean up Trash Bin modal shell so all three permanent-deletion
// flows share one look, one field, and one message.

export default function PasswordConfirmDialog({
  open,
  count = 0,
  itemLabel = "record",
  itemLabelPlural = "records",
  title,
  bodyText,
  names = [],
  namesLabel = "Selected employees",
  confirmLabel = "Permanently Delete",
  busyLabel = "Deleting…",
  busy = false,
  onConfirm,
  onCancel,
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);
  const prevOpenRef = useRef(open);
  // Two clicks in one tick both see `busy === false`; the synchronous lock is
  // what actually prevents a duplicate purge request.
  const submitLock = useRef(createSubmitLock()).current;

  const label = count === 1 ? itemLabel : itemLabelPlural;

  // Fresh password + untouched error each time the dialog opens.
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      setPassword("");
      setError("");

      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }

    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy && !submitting) onCancel?.();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, submitting, onCancel]);

  if (!open) return null;

  const handleConfirm = async () => {
    if (!password.trim()) {
      setError("Enter your account password.");
      inputRef.current?.focus();
      return;
    }
    if (busy || !submitLock.start()) return;

    setSubmitting(true);
    setError("");

    try {
      // The server verifies the password as part of the deletion; anything it
      // rejects (400/401) is shown here with the dialog still open.
      await onConfirm(password);
    } catch (err) {
      setError(err?.message || "Incorrect password.");
      setPassword("");
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
      submitLock.finish();
    }
  };

  const previewNames = names.slice(0, 5);
  const remainingNames = names.length - previewNames.length;

  return createPortal(
    <div
      className="trash-cleanup-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !submitting) onCancel?.();
      }}
    >
      <div
        className="trash-cleanup-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trash-purge-title"
      >
        <button
          type="button"
          className="trash-cleanup-close"
          aria-label="Close"
          disabled={busy || submitting}
          onClick={onCancel}
        >
          <X size={16} />
        </button>

        <div className="trash-cleanup-header">
          <div className="trash-cleanup-icon">
            <Trash2 size={20} />
          </div>
          <div>
            <h2 id="trash-purge-title" className="trash-cleanup-title">
              {title}
            </h2>
          </div>
        </div>

        <p className="trash-confirm-body">{bodyText}</p>

        <p className="trash-confirm-count">
          {count} {label} will be permanently deleted.
        </p>

        {previewNames.length > 0 && (
          <div className="trash-confirm-names">
            <span className="trash-confirm-names-label">{namesLabel}</span>
            <ul>
              {previewNames.map((name, index) => (
                <li key={`${name}-${index}`}>{name}</li>
              ))}
              {remainingNames > 0 && (
                <li className="trash-confirm-names-more">and {remainingNames} more…</li>
              )}
            </ul>
          </div>
        )}

        <div className="trash-cleanup-warning">
          <AlertTriangle size={16} />
          <strong>WARNING: This is a destructive operation. Data cannot be recovered.</strong>
        </div>

        <PasswordConfirmField
          id="trashPurgePassword"
          value={password}
          onChange={(nextValue) => {
            setPassword(nextValue);
            setError("");
          }}
          error={error}
          disabled={busy || submitting}
          inputRef={inputRef}
          onEnter={handleConfirm}
        />

        <div className="trash-cleanup-actions">
          <button
            type="button"
            className="trash-cleanup-btn trash-cleanup-btn-ghost"
            onClick={onCancel}
            disabled={busy || submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="trash-cleanup-btn trash-cleanup-btn-danger"
            disabled={!password.trim() || busy || submitting || count === 0}
            onClick={handleConfirm}
          >
            {busy || submitting ? (
              <>
                <Loader size={14} className="spin" />
                {busy ? busyLabel : "Verifying…"}
              </>
            ) : (
              <>
                <Trash2 size={14} />
                {`${confirmLabel} ${count > 0 ? count : ""} ${label}`}
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
