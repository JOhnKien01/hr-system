import { useCallback, useEffect, useId, useSyncExternalStore } from "react";

import {
  closeDropdown,
  getActiveDropdownId,
  isDropdownOpen,
  openDropdown,
  subscribeToDropdown,
} from "../utils/dropdownManager";

// Shared open/close state for one custom dropdown.
//
// Every menu that uses this hook belongs to the same app-wide registry, so at
// most one dropdown is open anywhere in the app: opening this one closes
// whichever was open before.
//
// Returns [isOpen, setIsOpen] — the same shape as useState(false), so the
// existing dropdown components keep their handlers. setIsOpen accepts a
// boolean or an updater function.
export default function useDropdown() {
  const id = useId();

  const activeId = useSyncExternalStore(
    subscribeToDropdown,
    getActiveDropdownId,
    getActiveDropdownId,
  );

  const isOpen = activeId === id;

  const setIsOpen = useCallback(
    (next) => {
      const shouldOpen =
        typeof next === "function" ? next(isDropdownOpen(id)) : next;
      if (shouldOpen) openDropdown(id);
      else closeDropdown(id);
    },
    [id],
  );

  // A closed modal or form unmounts its fields; never leave one of them
  // registered as the open dropdown afterwards.
  useEffect(() => () => closeDropdown(id), [id]);

  return [isOpen, setIsOpen];
}
