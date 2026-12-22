import { useEffect, useRef } from "react";

// While a context menu / row action menu is open, a click outside it must
// only close the menu. The click that follows the outside mousedown would
// otherwise land on the page behind (a table row, a button, a checkbox).
let swallowTimer = null;

function swallowClick(event) {
  event.stopPropagation();
  event.preventDefault();
  window.removeEventListener("click", swallowClick, true);
  if (swallowTimer) {
    clearTimeout(swallowTimer);
    swallowTimer = null;
  }
}

function swallowNextClick() {
  window.addEventListener("click", swallowClick, true);
  if (swallowTimer) clearTimeout(swallowTimer);
  swallowTimer = window.setTimeout(() => {
    window.removeEventListener("click", swallowClick, true);
    swallowTimer = null;
  }, 400);
}

export default function useContextMenuDismiss(open, menuRef, onClose) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event) => {
      // Right-click is handled by each menu's own contextmenu logic.
      if (event.button === 2) return;
      const menu = menuRef?.current;
      if (menu && event.target instanceof Node && menu.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      swallowNextClick();
      closeRef.current?.();
    };
    document.addEventListener("mousedown", onMouseDown, true);
    return () => document.removeEventListener("mousedown", onMouseDown, true);
  }, [open, menuRef]);
}
