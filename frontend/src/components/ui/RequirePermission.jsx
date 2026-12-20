import { usePermissions } from "../../hooks/usePermission";
import { permissionAllows } from "../../utils/permissions.js";
import AccessDenied from "./AccessDenied";

// Page-level permission gate. It reads the live account permissions from
// AccountContext, so the page switches to AccessDenied (or back) as soon as
// the account profile reloads, for example after an admin changes this user's
// permissions. Missing permissions (still loading or unavailable) let the page
// render, matching usePermission; the server remains the authority.
//
// Pass `module` and `action` for one requirement, or `checks` with
// [{ module, action }, ...] to allow the page when any one of them is granted
// (used by pages that show two modules, such as Archive and Trash Bin).
export default function RequirePermission({
  module,
  action = "view",
  checks,
  pageName = "this page",
  className = "",
  children,
}) {
  const perms = usePermissions();
  const list = checks?.length ? checks : [{ module, action }];
  const allowed = list.some((item) =>
    permissionAllows(perms, item.module, item.action ?? "view"),
  );

  if (!allowed) {
    return <AccessDenied pageName={pageName} className={className} />;
  }
  return children;
}
