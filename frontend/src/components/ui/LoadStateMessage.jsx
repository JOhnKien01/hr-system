import { AlertTriangle } from "lucide-react";

import AccessDenied from "./AccessDenied";
import { isPermissionError } from "../../utils/permissionError";
import "../../styles/components/LoadStateMessage.css";

// =========================================================
// LOAD STATE MESSAGE
//
// Shared loading / error state for data-driven pages, matching
// the centered empty-state treatment used on the History page.
// Shows a short readable headline, with the original error text
// kept available under "Technical details" for debugging.
// A permission error becomes the friendly AccessDenied notice
// instead of a generic "Couldn't load" failure.
// =========================================================

function toDetailText(detail) {
  if (!detail) return "";
  if (typeof detail === "string") return detail;
  if (detail instanceof Error) return detail.message;
  if (typeof detail.message === "string") return detail.message;
  return String(detail);
}

function pageNameFromTitle(title) {
  const raw = String(title || "")
    .replace(/^Couldn['’]t load\s+/i, "")
    .replace(/^Could not load\s+/i, "")
    .trim();
  if (!raw) return "this page";
  if (/^the\b/i.test(raw)) return raw.charAt(0).toLowerCase() + raw.slice(1);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function LoadStateMessage({
  variant = "error",
  title = "Something went wrong",
  detail,
  pageName,
  className = "",
}) {
  const detailText = toDetailText(detail);
  const isError = variant === "error";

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

  if (isPermissionError(detail) || isPermissionError(detailText)) {
    return (
      <AccessDenied
        pageName={pageName || pageNameFromTitle(title)}
        className={className}
      />
    );
  }

  return (
    <div
      className={`load-state load-state-error ${className}`.trim()}
      role="alert"
    >
      <span className="load-state-icon" aria-hidden="true">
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
