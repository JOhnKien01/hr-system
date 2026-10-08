import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";

import "../styles/components/ExportMenu.css";

// Header action menu for export choices. `options` is an array of
// { label, onClick, icon?, hint?, divider?, heading? } — `heading` renders
// a non-clickable group label (with optional hint); `divider` draws a
// separator above the entry.
//
// When `scope` is provided the panel shows a small scope selector above the
// options: { options: [{ value, label }], value, onChange }. Clicking a scope
// keeps the menu open so the user can pick scope then format.
export default function ExportMenu({ label = "Export", options = [], scope = null }) {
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
          {scope && (
            <div className="export-menu-scope" role="group" aria-label="Export scope">
              <span className="export-menu-scope-label">Export scope</span>
              <div className="export-menu-scope-options">
                {scope.options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`export-menu-scope-option${
                      scope.value === option.value ? " active" : ""
                    }`}
                    role="menuitemradio"
                    aria-checked={scope.value === option.value}
                    onClick={() => scope.onChange(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}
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
