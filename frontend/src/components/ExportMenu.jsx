import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";

import "../styles/components/ExportMenu.css";

// Header action menu for export choices. `options` is an array of
// { label, onClick, icon?, hint?, divider?, heading? } — `heading` renders
// a non-clickable group label (with optional hint); `divider` draws a
// separator above the entry.
export default function ExportMenu({ label = "Export", options = [] }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (option) => {
    setOpen(false);
    option.onClick?.();
  };

  return (
    <div className="export-menu" ref={wrapperRef}>
      <button
        type="button"
        className="export-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Download size={15} />
        <span>{label}</span>
        <ChevronDown size={15} className={`export-menu-chevron${open ? " open" : ""}`} />
      </button>

      {open && (
        <div className="export-menu-panel" role="menu">
          {options.map((option, idx) => (
            <div key={`${idx}-${option.label}`}>
              {option.divider && <div className="export-menu-divider" />}
              {option.heading ? (
                <div className="export-menu-heading">
                  <span className="export-menu-heading-label">{option.label}</span>
                  {option.hint && (
                    <span className="export-menu-heading-hint">{option.hint}</span>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="export-menu-item"
                  role="menuitem"
                  onClick={() => handleSelect(option)}
                >
                  <span className="export-menu-item-icon">{option.icon}</span>
                  <span className="export-menu-item-text">
                    <span className="export-menu-item-label">{option.label}</span>
                    {option.hint && (
                      <span className="export-menu-item-hint">{option.hint}</span>
                    )}
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
