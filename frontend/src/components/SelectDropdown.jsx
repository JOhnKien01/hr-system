import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import "../styles/components/CertificateModal.css";
// The popup reuses the Export Personal Information menu's panel classes
// (export-menu-panel / export-menu-item) so both menus are the same
// styled element.
import "../styles/components/ExportMenu.css";

// Custom listbox — a native <select>'s option popup is drawn by the
// browser, so it cannot match the app's export menu. Options are
// { value, label } (a plain string is accepted too).
export default function SelectDropdown({
  label,
  value,
  options,
  onChange,
  id,
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const labelId = `${id}-label`;

  // Close on outside click (same pattern as ExportMenu).
  useEffect(() => {
    const handleOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const optionValue = (option) =>
    option && typeof option === "object" ? option.value : option;
  const optionLabel = (option) =>
    option && typeof option === "object" ? option.label : option;

  const select = (option) => {
    onChange(optionValue(option));
    setOpen(false);
  };

  // Keyboard: Arrow keys move between options, Escape closes and returns
  // focus to the trigger (Enter/Space come from the option buttons).
  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();

      const items = [
        ...wrapperRef.current.querySelectorAll(".coe-select-option"),
      ];
      const current = items.indexOf(document.activeElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(current + step + items.length) % items.length]?.focus();
    }
  };

  return (
    <div
      className="coe-field coe-select"
      ref={wrapperRef}
      onKeyDown={handleKeyDown}
    >
      <label id={labelId}>{label}</label>

      <button
        type="button"
        ref={triggerRef}
        className="coe-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelId}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span>{optionLabel(options.find((option) => optionValue(option) === value) ?? value)}</span>
        <ChevronDown
          size={14}
          className={`coe-select-chevron${open ? " open" : ""}`}
        />
      </button>

      {open && (
        <ul
          className="export-menu-panel coe-select-panel"
          role="listbox"
          aria-labelledby={labelId}
        >
          {options.map((option) => {
            const optionVal = optionValue(option);

            return (
              <l key={optionVal} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={value === optionVal}
                  className={`export-menu-item coe-select-option${
                    value === optionVal ? " active" : ""
                  }`}
                  onClick={() => select(option)}
                >
                  {optionLabel(option)}
                </button>
              </l>
            );
          })}
        </ul>
      )}
    </div>
  );
}
