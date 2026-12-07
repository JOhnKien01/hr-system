import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import "../../styles/components/RecordAudit.css";

// Shared read-only details dialog for the two audit tabs. It shows the
// record's metadata as a label/value grid and accepts optional children for
// a document preview or additional notes. Actions live in the footer.
export default function AuditDetailsModal({
  title,
  subtitle,
  fields = [],
  children,
  footer,
  onClose,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="audit-modal-overlay" onMouseDown={onClose}>
      <div
        className="audit-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="audit-modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>

          <button
            type="button"
            className="audit-modal-close"
            onClick={onClose}
            aria-label="Close details"
          >
            <X size={18} />
          </button>
        </div>

        <div className="audit-modal-body">
          {fields.length > 0 && (
            <dl className="audit-details-grid">
              {fields.map((field) => (
                <div className="audit-details-row" key={field.label}>
                  <dt>{field.label}</dt>
                  <dd>{field.value === "" || field.value == null ? "—" : field.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {children}
        </div>

        {footer && <div className="audit-modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
