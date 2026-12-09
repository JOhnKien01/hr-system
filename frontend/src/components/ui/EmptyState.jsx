import { SearchX } from "lucide-react";

import "../../styles/components/EmptyState.css";

// =========================================================
// EMPTY STATE
//
// Shared "nothing to render" treatment for lists, tables and
// cards: icon badge, headline, optional supporting line. Matches
// the centered treatment already used by the History page and by
// LoadStateMessage, so every list in the app reads the same way
// when the database returns no rows.
//
// Use for an empty result set only — a request that failed belongs
// in LoadStateMessage (variant="error"), not here.
// =========================================================

// =========================================================
// COMPONENT
// =========================================================

export default function EmptyState({
  // A lucide-react icon component, e.g. icon={UserX}.
  icon: Icon = SearchX,
  title,
  description,
  // "neutral" for plain empty data, "alert" when the empty state
  // itself reports a problem (e.g. a failed load).
  variant = "neutral",
  // Tighter padding for small containers (cards, side panels,
  // dropdown-width boxes).
  compact = false,
  className = "",
}) {
  if (!title && !description) return null;

  const classes = [
    "empty-state",
    variant === "alert" ? "empty-state-alert" : "",
    compact ? "empty-state-compact" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} role="status">
      {Icon && (
        <span className="empty-state-icon" aria-hidden="true">
          <Icon size={compact ? 18 : 22} strokeWidth={1.4} />
        </span>
      )}

      {title && <p className="empty-state-title">{title}</p>}

      {description && <p className="empty-state-text">{description}</p>}
    </div>
  );
}