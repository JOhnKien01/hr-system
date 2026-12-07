import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader, Lock } from "lucide-react";

import PinInput from "../auth/PinInput";
import SecurityPasscodeField from "../auth/SecurityPasscodeField";
import { useSecurityPasscode } from "../../context/SecurityPasscodeContext";
import useLockoutCountdown from "../../hooks/useLockoutCountdown";
import { createSubmitLock } from "../../utils/submitLock";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/components/SecurityPasscode.css";

// Identity check before a sensitive Service Record action. Mirrors the user's
// configured Application Lock method: 6-digit PIN or alphanumeric passcode.
// The dialog verifies for immediate feedback; the action endpoint re-checks the
// same passcode server-side before writing.
export default function ServiceRecordAuthDialog({ open, action, onVerified, onCancel }) {
  const { verifyPasscode, passcodeType, lockoutUntil } = useSecurityPasscode();
  const lockout = useLockoutCountdown(lockoutUntil);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);
  const prevOpenRef = useRef(open);
  // Two clicks in one tick both see `submitting === false`; this lock decides
  // synchronously so only one verification request is sent.
  const submitLock = useRef(createSubmitLock()).current;

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      setValue("");
      setError("");
      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }

    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) onCancel?.();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onCancel]);

  if (!open) return null;

  const isPin = passcodeType === "pin";
  const label = isPin ? "6-digit PIN" : "Security Passcode";

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (lockout.locked) {
      setError(lockout.message);
      return;
    }
    if (!value.trim()) {
      setError(`Enter your ${label}.`);
      inputRef.current?.focus();
      return;
    }
    if (!submitLock.start()) return;

    setSubmitting(true);
    setError("");

    let result;
    try {
      result = await verifyPasscode(value);
    } catch (err) {
      submitLock.finish();
      setSubmitting(false);
      setError(err?.message || "Could not verify your identity.");
      inputRef.current?.focus();
      return;
    }

    if (!result.ok) {
      submitLock.finish();
      setSubmitting(false);
      // A locked account is not an "incorrect passcode": keep the server's
      // countdown message and let the disabled controls prevent more attempts.
      if (!result.locked) setError(`Incorrect ${label}.`);
      setValue("");
      inputRef.current?.focus();
      return;
    }

    // The plaintext is handed to the caller only for the pending request; it is
    // never stored, logged or kept after the action completes.
    setValue("");
    submitLock.finish();
    setSubmitting(false);
    onVerified?.(value);
  };

  return createPortal(
    <div
      className="confirm-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onCancel?.();
      }}
    >
      <form
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="service-record-auth-title"
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-heading">
          <span className="confirm-icon neutral">
            <Lock size={18} />
          </span>
          <h3 id="service-record-auth-title" className="confirm-title">
            Verify your identity
          </h3>
        </div>

        <p className="confirm-message">
          For your security, enter your {label} to {action}.
        </p>

        <div className="confirm-field">
          {isPin ? (
            <PinInput
              id="service-record-auth-pin"
              label="PIN"
              value={value}
              onChange={(nextValue) => {
                setValue(nextValue);
                setError("");
              }}
              disabled={submitting || lockout.locked}
              autoFocus
              error={lockout.locked ? lockout.message : error}
            />
          ) : (
            <SecurityPasscodeField
              id="service-record-auth-passcode"
              label="Security Passcode"
              value={value}
              onChange={(nextValue) => {
                setValue(nextValue);
                setError("");
              }}
              error={lockout.locked ? lockout.message : error}
              disabled={submitting || lockout.locked}
              inputRef={inputRef}
            />
          )}
        </div>

        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-cancel-btn"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="confirm-primary-btn"
            disabled={!value.trim() || submitting || lockout.locked}
          >
            {submitting ? (
              <>
                <Loader size={14} className="security-passcode-spin" />
                Verifying…
              </>
            ) : (
              "Verify"
            )}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
