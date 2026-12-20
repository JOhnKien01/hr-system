// Builds the flat, per-page permission list from the module definitions
// returned by GET /api/admin/users/:id/permissions.
//
// Each module declares the pages that use its actions (for example the
// employees module has Employee Records, Service Records, Certificates, ...).
// The permission manager shows one card per page so an admin can search a page
// name ("Dashboard") and see every permission that can be rendered there.
export function buildPermissionPages(modules) {
  const pages = [];
  for (const [moduleKey, def] of Object.entries(modules || {})) {
    const moduleLabel = def?.label || moduleKey;
    const allActions = Array.isArray(def?.actions) ? def.actions : [];
    const declared = Array.isArray(def?.pages) && def.pages.length > 0
      ? def.pages
      : [{ label: moduleLabel, actions: allActions }];
    const used = new Set();
    declared.forEach((page, index) => {
      const actions = (page.actions || []).filter((action) => allActions.includes(action));
      actions.forEach((action) => used.add(action));
      pages.push({
        key: `${moduleKey}:${index}`,
        moduleKey,
        moduleLabel,
        label: page.label || moduleLabel,
        description: page.description || "",
        actions,
      });
    });
    // Defensive: an action not listed in any page stays reachable under an
    // "Other" card instead of disappearing from the screen.
    const leftover = allActions.filter((action) => !used.has(action));
    if (leftover.length > 0) {
      pages.push({
        key: `${moduleKey}:other`,
        moduleKey,
        moduleLabel,
        label: `${moduleLabel} — Other`,
        description: "",
        actions: leftover,
      });
    }
  }
  return pages;
}

// Filters page cards by page name, module name, action key, or action label.
// A page match (name or module) shows every action on that page; an action
// match shows only the matching rows, so the full list stays readable.
export function filterPermissionPages(pages, term, actionLabel = (action) => action) {
  const query = String(term || "").trim().toLowerCase();
  if (!query) {
    return (pages || []).map((page) => ({ ...page, matchedActions: page.actions }));
  }
  const result = [];
  for (const page of pages || []) {
    const pageHaystack = `${page.label} ${page.moduleLabel}`.toLowerCase();
    if (pageHaystack.includes(query)) {
      result.push({ ...page, matchedActions: page.actions });
      continue;
    }
    const matchedActions = page.actions.filter((action) => {
      const label = actionLabel(action) || "";
      return `${action} ${label}`.toLowerCase().includes(query);
    });
    if (matchedActions.length > 0) {
      result.push({ ...page, matchedActions });
    }
  }
  return result;
}
