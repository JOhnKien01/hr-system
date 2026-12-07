import LoadStateMessage from "./LoadStateMessage";

import "../../styles/components/PageLoader.css";

// =========================================================
// PAGE LOADER
//
// The standard "records are loading" card for data-driven
// pages (Plantilla Employees, Archive, Trash Bin, History).
//
// It wraps the shared LoadStateMessage spinner/message inside
// the white, rounded container the Contract of Service page
// uses around its loading state, so every list page shows the
// same card: only `message` changes between pages.
//
// LoadStateMessage already carries role="status" /
// aria-live="polite" and the single app-wide spinner, so the
// accessible semantics and animation stay in one place.
// =========================================================

export default function PageLoader({
  message = "Loading records...",
  className = "",
}) {
  return (
    <div className={`page-loader ${className}`.trim()}>
      <LoadStateMessage variant="loading" title={message} />
    </div>
  );
}
