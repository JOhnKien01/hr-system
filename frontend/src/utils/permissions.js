// Pure permission check shared by usePermission and the page-level
// RequirePermission gate so both apply the same rules.
export function permissionAllows(perms, module, action) {
  if (!perms) return true;
  const mod = perms?.[module];
  if (!mod) return true;
  if (mod[action]) return true;
  // A granted generic 'view' implies every *View action for that module.
  if ((action === "view" || /View$/.test(action)) && mod.view) return true;
  return false;
}
