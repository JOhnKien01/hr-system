import { createPortal } from "react-dom";

import "../../styles/components/BulkActionBar.css";

// Generic bottom bar: callers put their own buttons in `children`. Reuses the
// bulk bar's portal + styles so there is only one floating-bar implementation.
export default function FloatingActionBar({
  open = true,
  label = "Page actions",
  className = "",
  overlayClassName = "",
  children,
}) {
  if (!open) return null;

  return createPortal(
    <div
      className={`bulk-bar-overlay ${overlayClassName}`.trim()}
      role="region"
      aria-label={label}
    >
      <div className={`bulk-bar bulk-bar-visible ${className}`.trim()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
