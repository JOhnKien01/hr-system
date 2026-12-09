import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Calendar, Clock, Loader, Trash2, X } from "lucide-react";

import { previewTrashCleanup } from "../../api/recordStateApi";
import { useSecurityPasscode } from "../../context/SecurityPasscodeContext";
import useLockoutCountdown from "../../hooks/useLockoutCountdown";
import { createSubmitLock } from "../../utils/submitLock";
import DatePicker from "../ui/DatePicker";
import PinInput from "../auth/PinInput";
import SecurityPasscodeField from "../auth/SecurityPasscodeField";

import "../../styles/components/TrashCleanupDialog.css";

// ─────────────────────────────────────────────────────────────────────────────
// TrashCleanupDialog
//
// Trash Bin cleanup with three scopes:
//   • Empty entire Trash Bin
//   • Records trashed more than N days ago (default 30)
//   • Records trashed before a custom date
//
// The affected-record count is PREVIEWED live from the server whenever the
// scope changes, and the confirm button stays disabled until the user enters
// their configured PIN or Security Passcode. It is verified against the user's
// stored hash by the server before the purge is requested.
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_DAYS = 30;
const MAX_DAYS = 3650;

// Common retention windows, offered as one-click chips so the "older than"
// scope is usable without typing a number.
const RETENTION_PRESETS = [30, 60, 90, 180, 365];

// The parent mounts this dialog only while it should be visible, so every
// open starts from a fresh state — no reset-on-open effect is needed.
export default function TrashCleanupDialog({ busy, onConfirm, onCancel }) {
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

  // Identity confirmation (PIN or passcode). Held in component state only —
  // never persisted or logged; it is sent to the verification endpoint on submit.
  const [passcode, setPasscode] = useState("");
  const [passcodeError, setPasscodeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);
  // React state updates a tick later, so a synchronous lock is what actually
  // stops a double-click (or Enter held down) from firing two purge requests.
  const submitLock = useRef(createSubmitLock()).current;

  // Autofocus the confirm input once mounted.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  // Scope inputs are valid only when the active scope has usable values —
  // derived (not state) so invalid input simply disables the preview.
  const daysValid = Number.isInteger(days) && days >= 1 && days <= MAX_DAYS;

  const isPin = passcodeType === "pin";
  const credentialLabel = isPin ? "6-digit PIN" : "Security Passcode";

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
        const data = await previewTrashCleanup(payload);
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
      {/* Empty everything */}
      <div
        className={`trash-cleanup-option${scope === "all" ? " selected" : ""}`}
      >
        <label className="trash-cleanup-option-head">
          <input
            type="radio"
            name="trash-cleanup-scope"
            checked={scope === "all"}
            onChange={() => setScope("all")}
          />
          <Trash2 size={16} className="trash-cleanup-option-icon" />
          <span className="trash-cleanup-option-text">
            <span className="trash-cleanup-option-title">
              Empty the entire Trash Bin
            </span>
            <span className="trash-cleanup-option-hint">
              Permanently deletes every record currently in the Trash Bin.
            </span>
          </span>
        </label>
      </div>

      {/* Older than N days */}
      <div
        className={`trash-cleanup-option${scope === "older_than" ? " selected" : ""}`}
      >
        <label className="trash-cleanup-option-head">
          <input
            type="radio"
            name="trash-cleanup-scope"
            checked={scope === "older_than"}
            onChange={() => setScope("older_than")}
          />
          <Clock size={16} className="trash-cleanup-option-icon" />
          <span className="trash-cleanup-option-text">
            <span className="trash-cleanup-option-title">
              Records trashed more than
            </span>
            <span className="trash-cleanup-option-hint">
              {scope === "older_than" && daysValid
                ? `Keeps the last ${days} days recoverable.`
                : "Keeps recent deletions recoverable."}
            </span>
          </span>
        </label>

        {/* Controls sit outside the <label> so the label's implicit radio
            activation cannot swallow the click on the input itself. */}
        <div className="trash-cleanup-days-row">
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

        <div className="trash-cleanup-presets">
          {RETENTION_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`trash-cleanup-preset${days === preset ? " active" : ""}`}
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
        className={`trash-cleanup-option${scope === "before" ? " selected" : ""}`}
      >
        <label className="trash-cleanup-option-head">
          <input
            type="radio"
            name="trash-cleanup-scope"
            checked={scope === "before"}
            onChange={() => setScope("before")}
          />
          <Calendar size={16} className="trash-cleanup-option-icon" />
          <span className="trash-cleanup-option-text">
            <span className="trash-cleanup-option-title">
              Records trashed before a custom date
            </span>
            <span className="trash-cleanup-option-hint">
              Deletes everything trashed strictly before that day.
            </span>
          </span>
        </label>

        {/* Only mounted for the active scope: the shared DatePicker has no
            disabled state, and an always-open picker inside an unselected
            option is confusing. Its popup portals at a higher z-index than
            this dialog, so it is not clipped. */}
        {scope === "before" && (
          <div className="trash-cleanup-days-row trash-cleanup-date-row">
            <DatePicker
              name="trashCleanupBefore"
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

  // The scope half of the purge payload. The passcode is sent alongside it and
  // re-verified by the server before anything is deleted.
  const scopePayload = () =>
    scope === "older_than"
      ? { scope, days }
      : scope === "before"
        ? { scope, before }
        : { scope: "all" };

  const handleDelete = async () => {
    if (lockout.locked) {
      setPasscodeError(lockout.message);
      return;
    }
    if (!passcode.trim()) {
      setPasscodeError(`Enter your ${credentialLabel}.`);
      inputRef.current?.focus();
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
      inputRef.current?.focus();
      return;
    }
    if (!verified.ok) {
      setSubmitting(false);
      submitLock.finish();
      // A locked account is not an "incorrect" passcode: the dialog shows the
      // same server-provided countdown as the unlock screen and stays disabled.
      if (!verified.locked) setPasscodeError(`Incorrect ${credentialLabel}.`);
      setPasscode("");
      inputRef.current?.focus();
      return;
    }

    try {
      // The passcode was verified on the server for immediate feedback; the
      // parent forwards it because the purge endpoint re-verifies it before
      // deleting anything.
      await onConfirm(scopePayload(), passcode);
    } catch (err) {
      setPasscodeError(err?.message || "Could not permanently delete the matching records.");
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
      submitLock.finish();
    }
  };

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
        aria-label="Clean up Trash Bin"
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
          <div className="trash-cleanup-heading">
            <h2 className="trash-cleanup-title">Clean up Trash Bin</h2>
            <p className="trash-cleanup-subtitle">
              This action is IRREVERSIBLE. Permanently removes records and all their service history. These records cannot be recovered once deleted.
            </p>
          </div>
        </div>

        <div className="trash-cleanup-options">{scopeOptions}</div>

        {/* ── LIVE PREVIEW ── */}
        <div className="trash-cleanup-preview">
          {previewError ? (
            <span className="trash-cleanup-preview-error">
              <AlertTriangle size={14} />
              {previewError}
            </span>
          ) : previewing ? (
            <span className="trash-cleanup-preview-loading">
              <Loader size={14} className="spin" />
              Counting affected records…
            </span>
          ) : preview ? (
            <>
              <span className="trash-cleanup-preview-count">
                <strong>{countLabel}</strong> will be PERMANENTLY DELETED —{" "}
                {preview.summary}.
              </span>
              {preview.samples?.length > 0 && (
                <span className="trash-cleanup-preview-samples">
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
          <div className="trash-cleanup-warning">
            <AlertTriangle size={16} />
            <strong>WARNING: This is a destructive operation. Data cannot be recovered.</strong>
          </div>
        )}

        {/* ── IDENTITY — server-verified before the purge request ── */}
        <form onSubmit={(event) => event.preventDefault()}>
          {isPin ? (
            <PinInput
              id="trashCleanupPin"
              label="PIN"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setPasscodeError("");
              }}
              error={lockout.locked ? lockout.message : passcodeError}
              disabled={busy || submitting || lockout.locked || !preview || preview.count === 0}
              inputRef={inputRef}
            />
          ) : (
            <SecurityPasscodeField
              id="trashCleanupPasscode"
              value={passcode}
              onChange={(nextValue) => {
                setPasscode(nextValue);
                setPasscodeError("");
              }}
              error={lockout.locked ? lockout.message : passcodeError}
              disabled={busy || submitting || lockout.locked || !preview || preview.count === 0}
              inputRef={inputRef}
              onEnter={handleDelete}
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
            className="trash-cleanup-btn trash-cleanup-btn-danger"
            disabled={!passcode.trim() || busy || submitting || previewing || lockout.locked || count === 0}
            onClick={handleDelete}
          >
            {busy || submitting ? (
              <>
                <Loader size={14} className="spin" />
                {"Deleting…"}
              </>
            ) : (
              <>
                <Trash2 size={14} />
                {`Permanently Delete ${count > 0 ? count : ""} ${count === 1 ? "record" : "records"}`}
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
