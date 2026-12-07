import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import "../../styles/components/BulkActionBar.css";

/**
 * Floating bottom bulk action bar — reusable for any multi-select page.
 * Renders via createPortal at document.body so it sits above everything.
 * Accepts an `actions` array to define custom buttons.
 */
export default function BulkActionBar({
  open,
  count = 0,
  itemLabel = "record",
  itemLabelPlural = "records",
  onClear,
  busy = false,
  // Custom actions: [{ icon: LucideIcon, label: string, className: string, onClick: fn, disabled?: boolean }]
  actions = [],
}) {
  const prevOpenRef = useRef(open);
  const barRef = useRef(null);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      requestAnimationFrame(() => {
        barRef.current?.classList.add("bulk-bar-visible");
      });
    } else if (!open && wasOpen) {
      barRef.current?.classList.remove("bulk-bar-visible");
    }
  }, [open]);

  const handleBackdropClick = () => {
    if (!busy) onClear?.();
  };

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) {
        onClear?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onClear]);

  if (!open) return null;

  return createPortal(
    <div
      className="bulk-bar-overlay"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label="Bulk actions"
    >
      <div
        className="bulk-bar bulk-bar--selection"
        ref={barRef}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="bulk-bar-count">
          {count} {count === 1 ? itemLabel : itemLabelPlural} selected
        </span>

        <div className="bulk-bar-actions">
          <button
            type="button"
            className="bulk-bar-clear"
            onClick={() => !busy && onClear?.()}
            disabled={busy}
            aria-label="Clear selection"
          >
            <X size={16} strokeWidth={2.2} />
            <span>Clear</span>
          </button>

          {actions.map((action, idx) => (
            <button
              key={idx}
              type="button"
              className={`bulk-bar-action ${action.className || ""}`}
              onClick={() => !busy && !action.disabled && action.onClick?.()}
              disabled={busy || action.disabled}
            >
              {action.icon && <action.icon size={16} strokeWidth={2.2} />}
              <span>{action.label} {count}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}