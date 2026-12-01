import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Calendar, Clock, Loader, Trash2, X } from "lucide-react";

import { previewHistoryCleanup } from "../api/historyApi";
import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import useLockoutCountdown from "../hooks/useLockoutCountdown";
import { createSubmitLock } from "../utils/submitLock";
import DatePicker from "./DatePicker";
import PinInput from "./PinInput";
import SecurityPasscodeField from "./SecurityPasscodeField";

import "../styles/components/HistoryCleanupDialog.css";

// ─────────────────────────────────────────────────────────────────────────────
// HistoryCleanupDialog
//
// History logs cleanup with three scopes:
//   • Clear all history logs
//   • Logs older than N days ago (default 30)
//   • Logs before a custom date
//
// The affected-record count is PREVIEWED live from the server whenever the
// scope changes, and the confirm button stays disabled until the user types
// the confirm word — the action permanently deletes records and must never
// fire by accident.
// ─────────────────────────────────────────────────────────────────────────────

const CONFIRM_WORD = "I Agree";
const DEFAULT_DAYS = 30;
const MAX_DAYS = 3650;

// Common retention windows, offered as one-click chips so the "older than"
// scope is usable without typing a number.
const RETENTION_PRESETS = [30, 60, 90, 180, 365];

// The parent mounts this dialog only while it should be visible, so every
// open starts from a fresh state — no reset-on-open effect is needed.
export default function HistoryCleanupDialog({ busy, onConfirm, onCancel }) {
  const { verifyPasscode, passcodeType, lockoutUntil } = useSecurityPasscode();
  const lockout = useLockoutCountdown(lockoutUntil);
  const [scope, setScope] = useState("older_than"); // safest sensible default
  // A number while the field holds a usable value, or "" while it is empty —
  // clearing the field must not silently become "0 days" (which would delete
  // nothing) and must not block the dialog.
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [before, setBefore] = useState("");

  const [preview, setPreview] = useState(null); // { count, summary, samples }
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const [typedValue, setTypedValue] = useState("");
  const inputRef = useRef(null);

  // Identity confirmation (PIN or passcode). Held in component state only —
  // never persisted or logged; the parent forwards it so the purge endpoint
  // can re-verify it server-side before deleting anything.
  const [passcode, setPasscode] = useState("");
  const [passcodeError, setPasscodeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const passcodeRef = useRef(null);
  // React state lands a tick later, so the synchronous lock is what actually
  // stops a double-click / held Enter from firing two purge requests.
  const submitLock = useRef(createSubmitLock()).current;

  const isConfirmed =
    typedValue.trim().toLowerCase() === CONFIRM_WORD.toLowerCase() &&
    preview?.count > 0;

  const isPin = passcodeType === "pin";
  const credentialLabel = isPin ? "6-digit PIN" : "Security Passcode";

  // Autofocus the confirm input once mounted.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  // Scope inputs are valid only when the active scope has usable values —
  // derived (not state) so invalid input simply disables the preview.
  const daysValid = Number.isInteger(days) && days >= 1 && days <= MAX_DAYS;

  const scopeReady =
    (scope === "all") ||
    (scope === "older_than" && daysValid) ||
    (scope === "before" && Boolean(before));

  // Live preview: whenever the scope inputs change (debounced), ask the
  // server how many records match.
  useEffect(() => {
    if (!scopeReady) return undefined;

    const timer = setTimeout(async () => {
      setPreviewing(true);
      setPreviewError(null);
      try {
        const payload =
          scope === "older_than"
            ? { scope, days }
            : scope === "before"
              ? { scope, before }
              : { scope: "all" };
        const data = await previewHistoryCleanup(payload);
        setPreview(data);
      } catch (err) {
        setPreview(null);
        setPreviewError(err.message);
      } finally {
        setPreviewing(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [scope, days, before, scopeReady]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy && !submitting) onCancel?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, submitting, onCancel]);

  const count = preview?.count ?? 0;
  const countLabel =
    previewing && !preview
      ? "…"
      : `${count} ${count === 1 ? "record" : "records"}`;

  const scopeOptions = (
    <>
      {/* Clear everything */}
      <div
        className={`history-cleanup-option${scope === "all" ? " selected" : ""}`}
      >
        <label className="history-cleanup-option-head">
          <input
            type="radio"
            name="history-cleanup-scope"
            checked={scope === "all"}
            onChange={() => setScope("all")}
          />
          <Trash2 size={16} className="history-cleanup-option-icon" />
          <span className="history-cleanup-option-text">
            <span className="history-cleanup-option-title">
              Clear all history logs
            </span>
            <span className="history-cleanup-option-hint">
              Permanently deletes every audit and system log.
            </span>
          </span>
        </label>
      </div>

      {/* Older than N days */}
      <div
        className={`history-cleanup-option${scope === "older_than" ? " selected" : ""}`}
      >
        <label className="history-cleanup-option-head">
          <input
            type="radio"
            name="history-cleanup-scope"
            checked={scope === "older_than"}
            onChange={() => setScope("older_than")}
          />
          <Clock size={16} className="history-cleanup-option-icon" />
          <span className="history-cleanup-option-text">
            <span className="history-cleanup-option-title">
              Logs older than
            </span>
            <span className="history-cleanup-option-hint">
              {scope === "older_than" && daysValid
                ? `Keeps the most recent ${days} days of activity.`
                : "Keeps recent activity in history."}
            </span>
          </span>
        </label>

        {/* Controls sit outside the <label> so the label's implicit radio
            activation cannot swallow the click on the input itself. */}
        <div className="history-cleanup-days-row">
          <input
            type="number"
            min="1"
            max={MAX_DAYS}
            step="1"
            inputMode="numeric"
            value={days}
            aria-label="Retention window in days"
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (raw === "") {
                setDays("");
                return;
              }
              const parsed = Number(raw);
              setDays(
                Number.isFinite(parsed)
                  ? Math.min(Math.max(Math.floor(parsed), 0), MAX_DAYS)
                  : "",
              );
            }}
            disabled={busy || scope !== "older_than"}
          />
          <span>days old</span>
        </div>

        <div className="history-cleanup-presets">
          {RETENTION_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`history-cleanup-preset${days === preset ? " active" : ""}`}
              disabled={busy || scope !== "older_than"}
              onClick={() => {
                setScope("older_than");
                setDays(preset);
              }}
            >
              {preset}d
            </button>
          ))}
        </div>
      </div>

      {/* Before a custom date */}
      <div
        className={`history-cleanup-option${scope === "before" ? " selected" : ""}`}
      >
        <label className="history-cleanup-option-head">
          <input
            type="radio"
            name="history-cleanup-scope"
            checked={scope === "before"}
            onChange={() => setScope("before")}
          />
          <Calendar size={16} className="history-cleanup-option-icon" />
          <span className="history-cleanup-option-text">
            <span className="history-cleanup-option-title">
              Logs before a custom date
            </span>
            <span className="history-cleanup-option-hint">
              Deletes all logs strictly before that day.
            </span>
          </span>
        </label>

        {/* Only mounted for the active scope: the shared DatePicker has no
            disabled state, and an always-open picker inside an unselected
            option is confusing. Its popup portals at a higher z-index than
            this dialog, so it is not clipped. */}
        {scope === "before" && (
          <div className="history-cleanup-days-row history-cleanup-date-row">
            <DatePicker
              name="historyCleanupBefore"
              value={before}
              onChange={(event) => setBefore(event.target.value)}
              placeholder="Pick a cutoff date"
              defaultDate={new Date()}
              forceBelow
              allowClear
            />
          </div>
        )}
      </div>
    </>
  );

  const scopePayload = () =>
    scope === "older_than"
      ? { scope, days }
      : scope === "before"
        ? { scope, before }
        : { scope: "all" };

  const handleConfirm = async () => {
    if (lockout.locked) {
      setPasscodeError(lockout.message);
      return;
    }
    if (!passcode.trim()) {
      setPasscodeError(`Enter your ${credentialLabel}.`);
      passcodeRef.current?.focus();
      return;
    }
    if (!preview || preview.count === 0) return;
    if (!submitLock.start()) return;

    setSubmitting(true);
    setPasscodeError("");

    let verified;
    try {
      verified = await verifyPasscode(passcode);
    } catch (err) {
      setSubmitting(false);
      submitLock.finish();
      setPasscodeError(err?.message || `Could not verify your ${credentialLabel}.`);
      passcodeRef.current?.focus();
      return;
    }
    if (!verified.ok) {
      setSubmitting(false);
      submitLock.finish();
      // A locked account is not an "incorrect" passcode: the dialog shows the
      // same server-provided countdown as the unlock screen and stays disabled.
      if (!verified.locked) setPasscodeError(`Incorrect ${credentialLabel}.`);
      setPasscode("");
      passcodeRef.current?.focus();
      return;
    }

    try {
      await onConfirm(scopePayload(), passcode);
    } catch (err) {
      setPasscodeError(err?.message || "Could not permanently delete the matching History records.");
      passcodeRef.current?.focus();
    } finally {
      setSubmitting(false);
      submitLock.finish();
    }
  };

  return createPortal(
    <div
      className="history-cleanup-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !submitting) onCancel?.();
      }}
    >
      <div
        className="history-cleanup-dialog"
        role="dialog"
        aria-modal="true"
            aria-label="Clean up History Logs"
          >
        <button
          type="button"
          className="history-cleanup-close"
          aria-label="Close"
          disabled={busy}
          onClick={onCancel}
        >
          <X size={16} />
        </button>

        <div className="history-cleanup-header">
          <div className="history-cleanup-icon">
            <Trash2 size={20} />
          </div>
          <div>
            <h2 className="history-cleanup-title">Clean up History Logs</h2>
            <p className="history-cleanup-subtitle">
              This action is IRREVERSIBLE. Permanently removes audit and system logs. All selected history records will be destroyed and cannot be recovered.
            </p>
          </div>
        </div>

        <div className="history-cleanup-options">{scopeOptions}</div>

        {/* ── LIVE PREVIEW ── */}
        <div className="history-cleanup-preview">
          {previewError ? (
            <span className="history-cleanup-preview-error">
              <AlertTriangle size={14} />
              {previewError}
            </span>
          ) : previewing ? (
            <span className="history-cleanup-preview-loading">
              <Loader size={14} className="spin" />
              Counting affected records…
            </span>
          ) : preview ? (
            <>
              <span className="history-cleanup-preview-count">
                <strong>{countLabel}</strong> will be PERMANENTLY DELETED —{" "}
                {preview.summary}.
              </span>
              {preview.samples?.length > 0 && (
                <span className="history-cleanup-preview-samples">
                  Including: {preview.samples.join(", ")}
                  {count > preview.samples.length
                    ? `, and ${count - preview.samples.length} more…`
                    : ""}
                </span>
              )}
            </>
          ) : null}
        </div>

        {preview && preview.count > 0 && (
          <div className="history-cleanup-warning">
            <AlertTriangle size={16} />
            <strong>WARNING: This is a destructive operation. Data cannot be recovered.</strong>
          </div>
        )}

        {/* ── TYPE-TO-CONFIRM ── */}
        <label className="history-cleanup-confirm-row">
          <span>
            Type <strong>{CONFIRM_WORD}</strong> to acknowledge this irreversible action
          </span>
          <input
            ref={inputRef}
            type="text"
            value={typedValue}
            placeholder={CONFIRM_WORD}
            onChange={(event) => setTypedValue(event.target.value)}
            disabled={busy || !preview || preview.count === 0}
          />
        </label>

        {/* ── IDENTITY — server-verified before the purge request ── */}
        <form onSubmit={(event) => event.preventDefault()}>
          {isPin ? (
            <PinInput
              id="historyCleanupPin"
              label="PIN"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setPasscodeError("");
              }}
              error={lockout.locked ? lockout.message : passcodeError}
              disabled={busy || submitting || lockout.locked || !preview || preview.count === 0}
              inputRef={passcodeRef}
            />
          ) : (
            <SecurityPasscodeField
              id="historyCleanupPasscode"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setPasscodeError("");
              }}
              error={lockout.locked ? lockout.message : passcodeError}
              disabled={busy || submitting || lockout.locked || !preview || preview.count === 0}
              inputRef={passcodeRef}
              onEnter={handleConfirm}
            />
          )}
        </form>

        <div className="history-cleanup-actions">
          <button
            type="button"
            className="history-cleanup-btn history-cleanup-btn-ghost"
            onClick={onCancel}
            disabled={busy || submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="history-cleanup-btn history-cleanup-btn-danger"
            disabled={!isConfirmed || busy || submitting || previewing || lockout.locked || count === 0}
            onClick={handleConfirm}
          >
            <Trash2 size={14} />
            {busy
              ? "Deleting…"
              : `Permanently Delete ${count > 0 ? count : ""} ${count === 1 ? "record" : "records"}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
