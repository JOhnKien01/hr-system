import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader, Trash2, X } from "lucide-react";

import PinInput from "./PinInput";
import SecurityPasscodeField from "./SecurityPasscodeField";
import { useSecurityPasscode } from "../../context/SecurityPasscodeContext";
import useLockoutCountdown from "../../hooks/useLockoutCountdown";
import { createSubmitLock } from "../../utils/submitLock";

import "../../styles/components/TrashCleanupDialog.css";
import "../../styles/components/SecurityPasscodeConfirmDialog.css";

// Permanent-delete confirmation for the Trash Bin. The user re-enters the
// configured Application Lock (6-digit PIN or alphanumeric Security Passcode),
// verified against the stored hash by the server before the delete is requested.
//
// Reuses the Clean up Trash Bin modal shell so all three permanent-deletion
// flows share one look, one warning and one lock-type-aware field.

export default function SecurityPasscodeConfirmDialog({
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
  danger = true,
  hideCount = false,
  hideWarning = false,
  icon: IconOverride,
  onConfirm,
  onCancel,
}) {
  const { verifyPasscode, passcodeType, lockoutUntil } = useSecurityPasscode();
  const lockout = useLockoutCountdown(lockoutUntil);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);
  const prevOpenRef = useRef(open);
  // Two clicks in one tick both see `busy === false`; the synchronous lock is
  // what actually prevents a duplicate purge request.
  const submitLock = useRef(createSubmitLock()).current;

  const label = count === 1 ? itemLabel : itemLabelPlural;
  const isPin = passcodeType === "pin";
  const Icon = IconOverride || Trash2;
  const credentialLabel = isPin ? "6-digit PIN" : "Security Passcode";

  // Fresh passcode + untouched error each time the dialog opens.
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      setPasscode("");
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
    if (lockout.locked) {
      setError(lockout.message);
      return;
    }
    if (!passcode.trim()) {
      setError(`Enter your ${credentialLabel}.`);
      inputRef.current?.focus();
      return;
    }
    if (busy || !submitLock.start()) return;

    setSubmitting(true);
    setError("");

    let verified;
    try {
      verified = await verifyPasscode(passcode);
    } catch (err) {
      setSubmitting(false);
      submitLock.finish();
      setError(err?.message || `Could not verify your ${credentialLabel}.`);
      inputRef.current?.focus();
      return;
    }
    if (!verified.ok) {
      setSubmitting(false);
      submitLock.finish();
      // A locked account is not an "incorrect" passcode: the dialog shows the
      // same server-provided countdown as the unlock screen and stays disabled.
      if (!verified.locked) setError(`Incorrect ${credentialLabel}.`);
      setPasscode("");
      inputRef.current?.focus();
      return;
    }

    try {
      // The passcode was verified on the server for immediate feedback; it is
      // handed to the caller too, because the delete endpoint re-verifies it
      // before touching any record.
      await onConfirm(passcode);
    } catch (err) {
      setError(err?.message || "Could not permanently delete the selected records.");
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
      className="trash-cleanup-overlay"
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
            <Icon size={20} />
          </div>
          <div>
            <h2 id="trash-purge-title" className="trash-cleanup-title">
              {title}
            </h2>
          </div>
        </div>

        <p className="trash-confirm-body">{bodyText}</p>

        {!hideCount ? (
          <p className="trash-confirm-count">
            {count} {label} will be permanently deleted.
          </p>
        ) : null}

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

        {!hideWarning ? (
          <div className="trash-cleanup-warning">
            <AlertTriangle size={16} />
            <strong>WARNING: This is a destructive operation. Data cannot be recovered.</strong>
          </div>
        ) : null}

        <div className="trash-cleanup-verification" aria-hidden="true">
          <span>Verify your application lock</span>
        </div>

        <form onSubmit={(event) => event.preventDefault()}>
          {isPin ? (
            <PinInput
              id="trashPurgePin"
              label="PIN"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setError("");
              }}
              error={lockout.locked ? lockout.message : error}
              disabled={busy || submitting || lockout.locked}
              inputRef={inputRef}
            />
          ) : (
            <SecurityPasscodeField
              id="trashPurgePasscode"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setError("");
              }}
              error={lockout.locked ? lockout.message : error}
              disabled={busy || submitting || lockout.locked}
              inputRef={inputRef}
              onEnter={handleConfirm}
            />
          )}
        </form>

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
            className={`trash-cleanup-btn ${danger ? "trash-cleanup-btn-danger" : "trash-cleanup-btn-primary"}`}
            disabled={!passcode.trim() || busy || submitting || lockout.locked || (!hideCount && count === 0)}
            onClick={handleConfirm}
          >
            {busy || submitting ? (
              <>
                <Loader size={14} className="spin" />
                {busyLabel}
              </>
            ) : (
              <>
                {hideCount ? confirmLabel : `${confirmLabel} ${count > 0 ? count : ""} ${label}`}
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
