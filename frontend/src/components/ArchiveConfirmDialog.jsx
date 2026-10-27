import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X, RotateCcw, Trash2, Archive } from "lucide-react";

import ConfirmCountdown from "./ConfirmCountdown";
import useConfirmCountdown from "../hooks/useConfirmCountdown";
import "../styles/components/ArchiveConfirmDialog.css";

// Verification dialog for bulk delete-to-archive / restore.
// The confirm button stays disabled until the user types the confirm word.
//
// actionType controls the visual theme:
//   "restore"  -> constructive (green/blue), icon=RotateCcw
//   "delete"   -> destructive (red), icon=Trash2
//   "archive"  -> warning (amber), icon=Archive
//   "warning"  -> warning (amber), icon=AlertTriangle

const ACTION_CONFIG = {
  restore: {
    icon: RotateCcw,
    accent: "var(--success-color)",
    accentBg: "var(--success-bg)",
    iconBg: "var(--success-bg)",
    iconColor: "var(--success-color)",
    confirmBg: "var(--success-color)",
    confirmHover: "var(--success-hover)",
    confirmBorder: "var(--success-color)",
  },
  delete: {
    icon: Trash2,
    accent: "var(--danger-color)",
    accentBg: "var(--danger-bg)",
    iconBg: "var(--danger-bg)",
    iconColor: "var(--danger-color)",
    confirmBg: "var(--danger-color)",
    confirmHover: "var(--danger-hover)",
    confirmBorder: "var(--danger-color)",
  },
  archive: {
    icon: Archive,
    accent: "var(--warning-color)",
    accentBg: "var(--warning-bg)",
    iconBg: "var(--warning-bg)",
    iconColor: "var(--warning-color)",
    confirmBg: "var(--warning-color)",
    confirmHover: "var(--warning-color)",
    confirmBorder: "var(--warning-color)",
  },
  warning: {
    icon: AlertTriangle,
    accent: "var(--warning-color)",
    accentBg: "var(--warning-bg)",
    iconBg: "var(--warning-bg)",
    iconColor: "var(--warning-color)",
    confirmBg: "var(--warning-color)",
    confirmHover: "var(--warning-color)",
    confirmBorder: "var(--warning-color)",
  },
};

export default function ArchiveConfirmDialog({
  open,
  count = 0,
  itemLabel = "employee record",
  itemLabelPlural = "employee records",
  title,
  bodyText,
  confirmWord = "archive",
  confirmLabel = "Archive",
  // Short label for the header badge. Defaults to confirmLabel; pass a
  // shorter string when confirmLabel is a phrase (e.g. "Move to Trash").
  badgeLabel,
  busyLabel = "Archiving…",
  icon: Icon,
  actionType = "warning", // "restore" | "delete" | "archive" | "warning"
  busy = false,
  onConfirm,
  onCancel,
  // Optional: person name to highlight who this action affects
  personName,
  personLabel = "Employee",
}) {
  const [typedValue, setTypedValue] = useState("");
  const inputRef = useRef(null);
  const prevOpenRef = useRef(open);
  const countdownReady = useConfirmCountdown(open);

  const config = ACTION_CONFIG[actionType] ?? ACTION_CONFIG.warning;
  const DynamicIcon = Icon ?? config.icon;

  const label = count === 1 ? itemLabel : itemLabelPlural;

  const isConfirmed =
    typedValue.trim().toLowerCase() === confirmWord.toLowerCase();
  const canConfirm = isConfirmed && countdownReady;

  // Clear the typed word and focus input when dialog opens.
  // Using a ref to track previous open state avoids the "setState in effect" lint warning.
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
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
    if (!canConfirm || busy) return;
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
        style={{ "--archive-accent": config.accent }}
      >
        {/* Colored accent bar at top */}
        <div className="archive-modal-accent" />

        {/* =============================================
            HEADER
        ============================================= */}

        <div className="archive-modal-header">
          <div className="archive-modal-heading">
            <span className="archive-modal-icon" style={{
              background: config.iconBg,
              color: config.iconColor,
            }}>
              <DynamicIcon size={20} />
            </span>

            <h3 id="archive-dialog-title" className="archive-modal-title">
              {title ?? `Restore ${count} ${label}?`}
            </h3>

            {/* Action badge */}
            <span className="archive-action-badge" style={{
              background: config.accentBg,
              color: config.accent,
            }}>
              {badgeLabel ?? confirmLabel.toUpperCase()}
            </span>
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
                You&apos;re about to <strong>{confirmLabel.toLowerCase()}</strong> {count} {label}.
              </>
            )}
          </p>

          {personName && (
            <div className="archive-person-highlight" style={{ borderColor: config.accent }}>
              <span className="archive-person-label">{personLabel}</span>
              <span className="archive-person-name">
                {personName}
              </span>
            </div>
          )}

          <label className="archive-modal-prompt" htmlFor="archive-confirm-input">
            Type <strong className="archive-confirm-word" style={{ color: config.accent }}>
              &ldquo;{confirmWord}&rdquo;
            </strong> to confirm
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
            style={{
              borderColor: typedValue ? (isConfirmed ? config.accent : "var(--warning-color)") : undefined,
              boxShadow: isConfirmed ? `0 0 0 3px color-mix(in srgb, ${config.accent} 13%, transparent)` : undefined,
            }}
          />

          {!isConfirmed && typedValue && (
            <p className="archive-modal-error" style={{ color: config.accent }}>
              Word does not match. Type exactly &ldquo;{confirmWord}&rdquo;.
            </p>
          )}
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
            disabled={!canConfirm || busy}
            style={{
              background: canConfirm ? config.confirmBg : undefined,
              borderColor: canConfirm ? config.confirmBorder : undefined,
              color: canConfirm ? "var(--on-accent)" : undefined,
              boxShadow: canConfirm ? `0 4px 14px color-mix(in srgb, ${config.accent} 25%, transparent)` : undefined,
            }}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>

        {!countdownReady && <ConfirmCountdown accent={config.accent} />}
      </div>
    </div>,
    document.body,
  );
}