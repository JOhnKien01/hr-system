import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cleanDisplayLabel } from "../../utils/display";
import useDropdown from "../../hooks/useDropdown";

import "../../styles/components/Sorting.css";

export default function FilterDropdown({
  label,
  value,
  onChange,
  options = [],
  scrollOnOpen = false,
  allLabel,
  portal = false,
}) {
  const [isOpen, setIsOpen] = useDropdown();
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState({});

  useEffect(() => {
    function handleClickOutside(e) {
      const inWrapper = wrapperRef.current && wrapperRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inWrapper && !inMenu) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsOpen]);

  useEffect(() => {
    if (!isOpen || !scrollOnOpen) return;
    wrapperRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isOpen, scrollOnOpen]);

  useEffect(() => {
    if (!portal || !isOpen || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const menuHeight = 240;
    const spaceBelow = vh - rect.bottom;
    const top = spaceBelow >= menuHeight || spaceBelow >= rect.top
      ? rect.bottom + 4
      : Math.max(8, rect.top - menuHeight - 4);
    setMenuStyle({
      position: "fixed",
      top: `${top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      zIndex: 1000,
    });
  }, [portal, isOpen]);

  const handleSelect = (optionValue) => {
    onChange(optionValue);
    setIsOpen(false);
  };

  const selected = options.find((o) => String(o.value) === String(value));
  const displayText = selected ? cleanDisplayLabel(selected.label) : label;

  const menu = (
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
  );

  return (
    <div className="filter-dropdown" ref={wrapperRef}>
      <button
        type="button"
        ref={triggerRef}
        className={`filter-dropdown-trigger${value ? " has-value" : ""}`}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span>{displayText}</span>
        <ChevronDown size={16} className={`filter-dropdown-chevron${isOpen ? " open" : ""}`} />
      </button>

      {isOpen && !portal && (
        <div className="filter-dropdown-menu">
          {menu}
        </div>
      )}

      {isOpen && portal && createPortal(
        <div ref={menuRef} className="filter-dropdown-menu filter-dropdown-menu--portal" style={menuStyle}>
          {menu}
        </div>,
        document.body
      )}
    </div>
  );
}
