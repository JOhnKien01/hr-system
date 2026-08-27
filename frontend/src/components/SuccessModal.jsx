import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import "../styles/components/SuccessModal.css";

export default function SuccessModal({
  open,
  title = "Success!",
  message,
  onClose,
  autoCloseMs = 2000,
}) {
  useEffect(() => {
    if (!open || !autoCloseMs) return;
    const timer = setTimeout(onClose, autoCloseMs);
    return () => clearTimeout(timer);
  }, [open, autoCloseMs, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="success-overlay" onMouseDown={onClose}>
      <div
        className="success-modal"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="success-icon">
          <Check size={40} strokeWidth={2.5} />
        </div>

        <h3 className="success-title">{title}</h3>

        {message && <p className="success-message">{message}</p>}

        <button
          type="button"
          className="success-done-btn"
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>,
    document.body
  );
}