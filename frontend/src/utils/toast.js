// Toast notifications - the app's single channel for operation feedback:
// a completed action, or an unexpected failure. They replaced the old
// full-screen SuccessModal popup everywhere.
//
// The confirmation dialogs (ConfirmDialog) still handle approval of
// destructive/sensitive actions BEFORE the operation runs. The flow is:
// confirm -> perform -> close dialog -> toast result. One user action
// never produces two notifications.
//
// The store is deliberately framework-free (no React), so plain modules -
// the export helpers, for instance - can raise a toast too.

export const TOAST_DURATION = {
  success: 2000,
  error: 4000,
};

let toasts = [];
let nextId = 1;
const listeners = new Set();
const timers = new Map();

function emit() {
  for (const listener of listeners) listener(toasts);
}

/** Subscribe to the toast list. Returns the unsubscribe function. */
export function subscribeToasts(listener) {
  listeners.add(listener);
  listener(toasts);
  return () => listeners.delete(listener);
}

/** Remove a toast (manual dismissal, or its timer firing). */
export function dismissToast(id) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((toast) => toast.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

/**
 * Show a toast.
 *
 * @param {string} message        what happened
 * @param {object} [options]
 * @param {"success"|"error"} [options.type="success"]
 * @param {number} [options.duration]  ms before it disappears
 * @param {string} [options.key]   a toast with the same key REPLACES the
 *                                  previous one, so one user action can
 *                                  never stack two result notifications
 */
export function showToast(message, options = {}) {
  const text = String(message ?? "").trim();
  if (!text) return null;

  const { type = "success", key = null } = options;
  const duration = options.duration ?? TOAST_DURATION[type] ?? TOAST_DURATION.success;
  const id = nextId++;

  const kept = key ? toasts.filter((toast) => toast.key !== key) : toasts;
  toasts = [...kept, { id, message: text, type, key, duration }];

  const timer = setTimeout(() => dismissToast(id), duration);
  timer.unref?.(); // node: a pending toast must not hold the process open
  timers.set(id, timer);

  emit();
  return id;
}

/** Compact confirmation that an operation succeeded (2s by default). */
export function showSuccess(message, options = {}) {
  return showToast(message, { ...options, type: "success" });
}

/** Compact report that an operation failed (4s by default). */
export function showError(message, options = {}) {
  return showToast(message, { ...options, type: "error" });
}
