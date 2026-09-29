import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Calendar, Clock, Loader, Trash2, X } from "lucide-react";

import { previewTrashCleanup } from "../api/recordStateApi";

import "../styles/components/TrashCleanupDialog.css";

// ─────────────────────────────────────────────────────────────────────────────
// TrashCleanupDialog
//
// Trash Bin cleanup with three scopes:
//   • Empty entire Trash Bin
//   • Records trashed more than N days ago (default 30)
//   • Records trashed before a custom date
//
// The affected-record count is PREVIEWED live from the server whenever the
// scope changes, and the confirm button stays disabled until the user types
// the confirm word — the action permanently deletes records and must never
// fire by accident.
// ─────────────────────────────────────────────────────────────────────────────

const CONFIRM_WORD = "delete";
const DEFAULT_DAYS = 30;

// The parent mounts this dialog only while it should be visible, so every
// open starts from a fresh state — no reset-on-open effect is needed.
export default function TrashCleanupDialog({ busy, onConfirm, onCancel }) {
  const [scope, setScope] = useState("older_than"); // safest sensible default
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [before, setBefore] = useState("");

  const [preview, setPreview] = useState(null); // { count, summary, samples }
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const [typedValue, setTypedValue] = useState("");
  const inputRef = useRef(null);

  const isConfirmed =
    typedValue.trim().toLowerCase() === CONFIRM_WORD && preview?.count > 0;

  // Autofocus the confirm input once mounted.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  // Scope inputs are valid only when the active scope has usable values —
  // derived (not state) so invalid input simply disables the preview.
  const scopeReady =
    (scope === "all") ||
    (scope === "older_than" && Number.isInteger(days) && days >= 1) ||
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
      if (event.key === "Escape" && !busy) onCancel?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);

  const count = preview?.count ?? 0;
  const countLabel =
    previewing && !preview
      ? "…"
      : `${count} ${count === 1 ? "record" : "records"}`;

  const scopeOptions = (
    <>
      {/* Empty everything */}
      <label
        className={`trash-cleanup-option${scope === "all" ? " selected" : ""}`}
      >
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

      {/* Older than N days */}
      <label
        className={`trash-cleanup-option${scope === "older_than" ? " selected" : ""}`}
      >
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
            Keeps recent deletions recoverable.
          </span>
          <span className="trash-cleanup-days-row">
            <input
              type="number"
              min="1"
              max="3650"
              value={days}
              onChange={(event) => {
                const value = Number(event.target.value);
                setDays(Number.isNaN(value) ? 0 : Math.floor(value));
              }}
              onClick={(event) => event.preventDefault()}
              disabled={scope !== "older_than"}
            />
            <span>days old</span>
          </span>
        </span>
      </label>

      {/* Before a custom date */}
      <label
        className={`trash-cleanup-option${scope === "before" ? " selected" : ""}`}
      >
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
          <span className="trash-cleanup-days-row">
            <input
              type="date"
              value={before}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(event) => setBefore(event.target.value)}
              onClick={(event) => event.preventDefault()}
              disabled={scope !== "before"}
            />
          </span>
        </span>
      </label>
    </>
  );

  return createPortal(
    <div
      className="trash-cleanup-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel?.();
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
          disabled={busy}
          onClick={onCancel}
        >
          <X size={16} />
        </button>

        <div className="trash-cleanup-header">
          <div className="trash-cleanup-icon">
            <Trash2 size={20} />
          </div>
          <div>
            <h2 className="trash-cleanup-title">Clean up Trash Bin</h2>
            <p className="trash-cleanup-subtitle">
              Permanently removes records and all their service history. This
              cannot be undone.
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
                <strong>{countLabel}</strong> will be permanently deleted —{" "}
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

        {/* ── TYPE-TO-CONFIRM ── */}
        <label className="trash-cleanup-confirm-row">
          <span>
            Type <strong>{CONFIRM_WORD}</strong> to confirm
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

        <div className="trash-cleanup-actions">
          <button
            type="button"
            className="trash-cleanup-btn trash-cleanup-btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="trash-cleanup-btn trash-cleanup-btn-danger"
            disabled={!isConfirmed || busy || previewing || count === 0}
            onClick={onConfirm}
          >
            <Trash2 size={14} />
            {busy
              ? "Deleting…"
              : `Delete ${count > 0 ? count : ""} ${count === 1 ? "record" : "records"} forever`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
