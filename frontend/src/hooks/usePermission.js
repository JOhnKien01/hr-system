import { useContext } from "react";

import { AccountContext } from "../context/account";

// Effective permissions for the signed-in account, as returned by /auth/me.
// Defaults to "allowed" while permissions are still loading or unavailable so
// the UI never locks everyone out; the server remains the authority and will
// still answer 403 for a forbidden action.
export function usePermissions() {
  const ctx = useContext(AccountContext);
  return ctx?.account?.permissions || null;
}

export function usePermission(module, action) {
  const perms = usePermissions();
  if (!perms) return true;
  const mod = perms?.[module];
  if (!mod) return true;
  if (mod[action]) return true;
  // A granted generic 'view' implies every *View action for that module.
  if ((action === "view" || /View$/.test(action)) && mod.view) return true;
  return false;
}

export default usePermission;