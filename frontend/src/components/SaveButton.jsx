import { Save } from "lucide-react";

export default function SaveButton({
  children,
  onClick,
  disabled = false,
  busy = false,
  busyLabel = "Saving…",
  hintId,
  showHint = false,
  className = "",
  type = "button",
  ariaLabel,
}) {
  const isDisabled = disabled || busy;
  const describedBy = hintId && disabled && !busy ? hintId : undefined;

  return (
    <>
      <button
        type={type}
        className={`settings-save-btn ${className}`.trim()}
        onClick={onClick}
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
      >
        <Save size={16} aria-hidden="true" />
        <span>{busy ? busyLabel : children}</span>
      </button>
      {showHint && disabled && !busy && hintId && (
        <p className="settings-save-btn-hint" id={hintId}>
          No changes to save.
        </p>
      )}
    </>
  );
}
