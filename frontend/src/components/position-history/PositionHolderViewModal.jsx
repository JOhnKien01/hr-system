import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { formatServiceDate } from "../../utils/positionHistory";

// Read-only detail view for one position holder.
export default function PositionHolderViewModal({ holder, onClose }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const current = holder.type === "current";

  return createPortal(
    <div
      className="phd-modal-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="phd-modal phd-modal-view"
        role="dialog"
        aria-modal="true"
        aria-labelledby="phd-holder-view-title"
      >
        <header className="phd-modal-head">
          <div className="phd-modal-heading">
            <h2 id="phd-holder-view-title">{holder.fullName}</h2>
            <p className="phd-modal-sub">
              {current ? "Current holder" : "Previous holder"} · {holder.source}
            </p>
          </div>
          <button
            type="button"
            className="phd-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div className="phd-modal-body">
          <dl className="phd-view-grid">
            <div className="phd-view-item">
              <dt>Position Title</dt>
              <dd>{holder.positionTitle || "Not recorded"}</dd>
            </div>
            <div className="phd-view-item">
              <dt>Employment Status</dt>
              <dd>{holder.employmentStatus || "Not recorded"}</dd>
            </div>
            <div className="phd-view-item">
              <dt>Service Period</dt>
              <dd>
                {formatServiceDate(holder.startDate) || "Not recorded"}
                {" — "}
                {holder.endDate ? formatServiceDate(holder.endDate) : "Present"}
              </dd>
            </div>
            <div className="phd-view-item">
              <dt>Record Type</dt>
              <dd>{current ? "Current holder" : "Previous holder"}</dd>
            </div>
            <div className="phd-view-item is-wide">
              <dt>Record Source</dt>
              <dd>{holder.source}</dd>
            </div>
            <div className="phd-view-item is-wide">
              <dt>Remarks</dt>
              <dd>{holder.remarks || "No remarks recorded"}</dd>
            </div>
          </dl>
        </div>

        <footer className="phd-modal-foot">
          <button type="button" className="confirm-primary-btn" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
