// =========================================================
// DROPDOWN MANAGER
//
// One app-wide registry of the custom dropdown that is currently open, so
// every menu (combo fields, listboxes, filter/sort menus, export menus,
// toolbar popovers) follows the same rule: opening one closes the previous.
//
// Plain module state instead of a React context on purpose: dropdowns live in
// modals, tables and portalled menus that do not share a convenient provider,
// and a portalled menu renders outside its field's React tree.
// =========================================================

let activeId = null;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getActiveDropdownId() {
  return activeId;
}

export function subscribeToDropdown(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isDropdownOpen(id) {
  return id !== null && id === activeId;
}

export function openDropdown(id) {
  if (id === null || id === undefined || activeId === id) return;
  activeId = id;
  emit();
}

// A stale dropdown (one that just unmounted, or an outside-click handler that
// fired after another menu opened) must never close someone else's menu.
export function closeDropdown(id) {
  if (id === null || id === undefined || activeId !== id) return;
  activeId = null;
  emit();
}

export function toggleDropdown(id) {
  if (id === null || id === undefined) return;
  if (activeId === id) closeDropdown(id);
  else openDropdown(id);
}

export function closeAllDropdowns() {
  if (activeId === null) return;
  activeId = null;
  emit();
}
