import { ShieldOff } from "lucide-react";

import "../../styles/components/AccessDenied.css";

// Page-level notice shown when the signed-in account lacks the permission a
// page needs. Names the page so the user knows exactly what is blocked and
// tells them to ask their Administrator instead of exposing a raw 403 error.
export default function AccessDenied({ pageName = "this page", className = "" }) {
  const name = String(pageName || "this page").trim() || "this page";
  return (
    <div className={`access-denied ${className}`.trim()} role="alert">
      <div className="access-denied-card">
        <span className="access-denied-icon" aria-hidden="true">
          <ShieldOff size={26} strokeWidth={1.8} />
        </span>
        <span className="access-denied-eyebrow">Access disabled</span>
        <h2 className="access-denied-title">Access to {name} is disabled</h2>
        <p className="access-denied-text">
          Your Administrator has turned off your permission to view {name}.
          Contact your Administrator if you need access to this page.
        </p>
        <p className="access-denied-hint">
          Access is managed per account in <strong>Roles &amp; Permissions</strong>.
          Ask your Administrator to enable it for you.
        </p>
      </div>
    </div>
  );
}
