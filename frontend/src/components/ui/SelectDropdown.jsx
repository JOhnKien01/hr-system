import { useEffect, useLayoutEffect, useRef, useState } from "react";

import useDropdown from "../../hooks/useDropdown";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

import { lightSurfaceClass } from "../../utils/lightSurface";

import "../../styles/components/CertificateModal.css";
// The popup reuses the Export Personal Information menu's panel classes
// (export-menu-panel / export-menu-item) so both menus are the same
// styled element.
import "../../styles/components/ExportMenu.css";

// Custom listbox — a native <select>'s option popup is drawn by the
// browser, so it cannot match the app's export menu. Options are
// { value, label } (a plain string is accepted too).
// ---------------------------------------------------------------------------
// STACKING LAYER FOR A PORTALLED PANEL
//
// A portalled menu is a child of <body>, so its z-index competes with the
// modal overlay that contains the trigger — not with the modal's own contents.
// A fixed number can never be right for every host, so read the nearest
// positioned ancestor's z-index and stack one layer above it. That keeps the
// menu above its own modal (the underlying bug: it used to sit *behind* the
// modal panel and looked like it was under the Current Contract card) without
// inventing arbitrary values or affecting any other surface.
// ---------------------------------------------------------------------------

function panelStackingLayer(element) {
  let node = element;
  let layer = 0;

  // The highest stacked ancestor wins: the menu has to clear every one of
  // them, not just the first. Cards and fields inside the modal may carry
  // small stacking values of their own, so a single "first match" could put
  // the portal behind the panel that contains the field.
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);

    if (style.position === "fixed" || style.position === "absolute") {
      const zIndex = Number(style.zIndex);
      if (Number.isFinite(zIndex) && zIndex > layer) layer = zIndex;
    }

    node = node.parentElement;
  }

  // No stacked ancestor (a dropdown on a plain page): stay above the band the
  // app's existing menus/overlays already use.
  return layer > 0 ? layer + 1 : 10000;
}

export default function SelectDropdown({
  label,
  value,
  options,
  onChange,
  id,
  disabled = false,
  fixedPanel = false,
  // Inline panel: the menu stays in normal flow inside the card that owns the
  // field (see coe-select-panel-inline) instead of being portalled, so it
  // reads as part of the form rather than floating over it. Nothing can clip
  // it and no stacking value is needed.
  inlinePanel = false,
  triggerClassName,
  panelClassName = "export-menu-panel coe-select-panel",
}) {
  const [open, setOpen] = useDropdown();

  // A fixed panel is portalled to <body>, so it cannot inherit the Light Mode
  // scope of the Add form or export dialog that opened it by ancestry. The
  // class is read from the trigger's own ancestors when the menu opens.
  const [surfaceClass, setSurfaceClass] = useState("");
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
  }, [setOpen]);

  // Fixed positioning for panels rendered in a scroll container: compute the
  // trigger's viewport rect so the popup is never clipped by the modal, a card
  // or the scrolling body. The panel is portalled to <body> (see the render)
  // and stacked above the overlay that owns the trigger. It opens directly
  // below the input, flips above it when there is not enough room, and its
  // height is capped to the available space with its own scrollbar.
  useLayoutEffect(() => {
    if (!fixedPanel || !open) return;

    const GAP = 6;
    const VIEWPORT_PADDING = 12;

    const update = () => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      const rect = trigger?.getBoundingClientRect();

      if (!rect) return;

      // The panel is exactly as wide as the field it belongs to, so every
      // option lines up with the trigger and long labels wrap instead of
      // overflowing.
      const panelWidth = Math.min(
        rect.width,
        window.innerWidth - VIEWPORT_PADDING * 2,
      );

      const panelHeight = panel?.offsetHeight || 0;
      const spaceBelow =
        window.innerHeight - rect.bottom - GAP - VIEWPORT_PADDING;
      const spaceAbove = rect.top - GAP - VIEWPORT_PADDING;
      const openAbove =
        panelHeight > 0 && spaceBelow < panelHeight && spaceAbove > spaceBelow;
      const available = Math.max(120, openAbove ? spaceAbove : spaceBelow);

      setPanelStyle({
        position: "fixed",
        top: openAbove
          ? Math.max(
              VIEWPORT_PADDING,
              rect.top - Math.min(panelHeight, available) - GAP,
            )
          : rect.bottom + GAP,
        left: Math.max(
          VIEWPORT_PADDING,
          Math.min(
            rect.left,
            window.innerWidth - panelWidth - VIEWPORT_PADDING,
          ),
        ),
        // Pin width/min/max inline: the panel's own class styles target an
        // in-flow menu (min-width: 100% resolves against the viewport for a
        // fixed element), which would otherwise stretch it off the field.
        width: panelWidth,
        minWidth: panelWidth,
        maxWidth: panelWidth,
        maxHeight: Math.min(320, available),
        overflowY: "auto",
        zIndex: panelStackingLayer(trigger),
      });
    };

    update();

    // Measure once more after the width/height are applied: wrapping can make
    // the panel taller than the unstyled measurement, which decides the flip.
    const frame = window.requestAnimationFrame(update);

    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [fixedPanel, open]);

  // Keep the current selection visible inside the panel's own scroll area when
  // the list opens (a long option list would otherwise start at the top). An
  // inline panel grows the dialog's own scroll area, so bring it into view too
  // — a menu opened near the footer would otherwise start below the fold.
  useEffect(() => {
    if (!open) return;

    if (inlinePanel) panelRef.current?.scrollIntoView?.({ block: "nearest" });

    const selected = panelRef.current?.querySelector(".coe-select-option.active");
    selected?.scrollIntoView?.({ block: "nearest" });
  }, [inlinePanel, open]);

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
      className={`${panelClassName}${surfaceClass}`}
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
      {label ? <label id={labelId}>{label}</label> : <span id={labelId} />}

      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        className={`coe-select-trigger${triggerClassName ? ` ${triggerClassName}` : ""}${disabled ? " is-disabled" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelId}
        onClick={() => {
          if (!open) setSurfaceClass(lightSurfaceClass(triggerRef.current));
          setOpen((previous) => !previous);
        }}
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