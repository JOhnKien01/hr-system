import { useContext } from "react";

import { AccountContext } from "../context/account";
import { permissionAllows } from "../utils/permissions.js";

// Effective permissions for the signed-in account, as returned by /auth/me.
// Defaults to "allowed" while permissions are still loading or unavailable so
// the UI never locks everyone out; the server remains the authority and will
// still answer 403 for a forbidden action.
export function usePermissions() {
  const ctx = useContext(AccountContext);
  return ctx?.account?.permissions || null;
}

export function usePermission(module, action) {
  return permissionAllows(usePermissions(), module, action);
}

export default usePermission;
