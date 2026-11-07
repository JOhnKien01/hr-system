import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Save,
} from "lucide-react";

const SAVE_STATUS = {
  saved: { label: "All changes saved", Icon: CheckCircle2 },
  unsaved: { label: "Unsaved changes", Icon: AlertTriangle },
  saving: { label: "Saving changes...", Icon: Loader2 },
  error: { label: "Failed to save changes", Icon: AlertCircle },
};

export default function SaveButton({
  children,
  onClick,
  disabled = false,
  dirty = !disabled,
  busy = false,
  failed = false,
  busyLabel = "Saving…",
  hintId,
  showStatus = false,
  className = "",
  type = "button",
  ariaLabel,
}) {
  const isDisabled = disabled || busy;
  const statusKey = busy ? "saving" : failed ? "error" : dirty ? "unsaved" : "saved";
  const { label, Icon } = SAVE_STATUS[statusKey];

  const handleClick = (event) => {
    if (isDisabled) return;
    onClick?.(event);
  };

  return (
    <div className="settings-save-control">
      {showStatus && (
        <span
          className={`settings-save-status settings-save-status--${statusKey}`}
          id={hintId}
          role="status"
          aria-live="polite"
        >
          <Icon
            size={14}
            className={busy ? "settings-save-spin" : undefined}
            aria-hidden="true"
          />
          {label}
        </span>
      )}
      <button
        type={type}
        className={`settings-save-btn ${className}`.trim()}
        onClick={handleClick}
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-describedby={showStatus && hintId ? hintId : undefined}
      >
        {busy ? (
          <Loader2 size={16} className="settings-save-spin" aria-hidden="true" />
        ) : (
          <Save size={16} aria-hidden="true" />
        )}
        <span>{busy ? busyLabel : children}</span>
      </button>
    </div>
  );
}
