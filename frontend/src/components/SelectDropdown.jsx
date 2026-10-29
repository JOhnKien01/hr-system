import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  fixedPanel = false,
  triggerClassName,
  panelClassName = "export-menu-panel coe-select-panel",
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const [panelStyle, setPanelStyle] = useState(null);
  const labelId = `${id}-label`;

  // Close on outside click (same pattern as ExportMenu).
  useEffect(() => {
    const handleOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        if (panelRef.current && panelRef.current.contains(event.target)) return;
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Fixed positioning for panels rendered in a scroll container: compute
  // the trigger's viewport rect so the popup is never clipped.
  useLayoutEffect(() => {
    if (!fixedPanel || !open) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPanelStyle({
        position: "fixed",
        top: rect.bottom - 10,
        left: rect.left,
        minWidth: rect.width,
        zIndex: 10000,
      });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [fixedPanel, open]);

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
        ...(panelRef.current?.querySelectorAll(".coe-select-option") ?? []),
      ];
      const current = items.indexOf(document.activeElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(current + step + items.length) % items.length]?.focus();
    }
  };

  const panel = open && (
    <ul
      ref={panelRef}
      className={panelClassName}
      role="listbox"
      aria-labelledby={labelId}
      style={fixedPanel ? panelStyle : undefined}
    >
      {options.map((option) => {
        const optionVal = optionValue(option);

        return (
          <li key={optionVal} role="presentation">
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
          </li>
        );
      })}
    </ul>
  );

  const body = (
    <div
      className="coe-field coe-select"
      ref={wrapperRef}
      onKeyDown={handleKeyDown}
    >
      <label id={labelId}>{label}</label>

      <button
        type="button"
        ref={triggerRef}
        className={`coe-select-trigger${triggerClassName ? ` ${triggerClassName}` : ""}`}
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

      {!fixedPanel && panel}
    </div>
  );

  if (fixedPanel && open && panel) {
    return (
      <>
        {body}
        {createPortal(panel, document.body)}
      </>
    );
  }

  return body;
}