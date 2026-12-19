// The API answers 403 for blocked permissions and admin-only actions. Some
// pages store err.message (a string) and others keep the Error object, so
// detect both shapes. Other 403s (for example a suspension-managed service
// record) carry their own specific message and must keep it as a normal error.
const PERMISSION_MESSAGE = /do not have permission|only an administrator|admin access required/i;

export function isPermissionError(errorOrText) {
  if (!errorOrText) return false;
  if (typeof errorOrText === "object") {
    const message = String(errorOrText.message || "");
    if (PERMISSION_MESSAGE.test(message)) return true;
    return Number(errorOrText.status) === 403 && !message;
  }
  return PERMISSION_MESSAGE.test(String(errorOrText));
}
