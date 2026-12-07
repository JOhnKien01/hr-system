import { AlertTriangle } from "lucide-react";

import "../../styles/components/LoadStateMessage.css";

// =========================================================
// LOAD STATE MESSAGE
//
// Shared loading / error state for data-driven pages, matching
// the centered empty-state treatment used on the History page.
// Shows a short readable headline, with the original error text
// kept available under "Technical details" for debugging.
// =========================================================

// ── HELPERS ──

function toDetailText(detail) {
  if (!detail) return "";
  if (typeof detail === "string") return detail;
  if (detail instanceof Error) return detail.message;
  if (typeof detail.message === "string") return detail.message;
  return String(detail);
}

// =========================================================
// COMPONENT
// =========================================================

export default function LoadStateMessage({
  variant = "error",
  title = "Something went wrong",
  detail,
  className = "",
}) {
  const detailText = toDetailText(detail);
  const isError = variant === "error";

  // ── LOADING ──

  if (!isError) {
    return (
      <div
        className={`load-state load-state-loading ${className}`.trim()}
        role="status"
        aria-live="polite"
      >
        <span className="load-state-spinner" aria-hidden="true"></span>

        <p className="load-state-title">{title}</p>
      </div>
    );
  }

  // ── ERROR ──

  return (
    <div
      className={`load-state load-state-error ${className}`.trim()}
      role="alert"
    >
      <span
        className="load-state-icon"
        aria-hidden="true"
      >
        <AlertTriangle size={22} strokeWidth={1.4} />
      </span>

      <h2 className="load-state-title">{title}</h2>

      {/* Keep the original exception text available without
          showing it as the primary message. */}

      {detailText && (
        <details className="load-state-details">
          <summary>Technical details</summary>

          <code className="load-state-details-text">{detailText}</code>
        </details>
      )}
    </div>
  );
}