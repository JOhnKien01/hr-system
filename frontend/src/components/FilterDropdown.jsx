import { useState, useRef, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { cleanDisplayLabel } from "../utils/display";

import "../styles/components/Sorting.css";

// Lightweight custom dropdown for toolbar filters — a styled trigger button
// plus a fully custom (non-native) options list, so it can actually be
// rounded/themed, unlike a native <select>'s popup.
// options: array of { value, label }
// allLabel: text for the "no filter" item (defaults to the trigger label)
export default function FilterDropdown({
  label,
  value,
  onChange,
  options = [],
  scrollOnOpen = false,
  allLabel,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  const selected = options.find((o) => String(o.value) === String(value));
  const displayText = selected ? cleanDisplayLabel(selected.label) : label;

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Bring the open menu into view when it would otherwise be cut off by the
  // viewport — used by the retirement year filter.
  useEffect(() => {
    if (!isOpen || !scrollOnOpen) return;
    wrapperRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isOpen, scrollOnOpen]);

  const handleSelect = (optionValue) => {
    onChange(optionValue);
    setIsOpen(false);
  };

  return (
    <div className="filter-dropdown" ref={wrapperRef}>
      <button
        type="button"
        className={`filter-dropdown-trigger${value ? " has-value" : ""}`}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span>{displayText}</span>
        <ChevronDown size={16} className={`filter-dropdown-chevron${isOpen ? " open" : ""}`} />
      </button>

      {isOpen && (
        <div className="filter-dropdown-menu">
          {/* Outer box owns the border/radius/clip; the inner list is the
              single scroll container, so its scrollbar stays inside the
              rounded dropdown instead of riding its outer edge. */}
          <ul className="filter-dropdown-list">
            <li
              className={`filter-dropdown-option${!value ? " selected" : ""}`}
              onClick={() => handleSelect("")}
            >
              {allLabel ?? label}
            </li>
            {options.map((opt) => (
              <li
                key={opt.value}
                className={`filter-dropdown-option${String(opt.value) === String(value) ? " selected" : ""}`}
                onClick={() => handleSelect(opt.value)}
              >
                {cleanDisplayLabel(opt.label)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
