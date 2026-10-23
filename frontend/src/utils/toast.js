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
  success: 4000,
  create: 4000,
  update: 4000,
  delete: 4000,
  info: 4000,
  warning: 7000,
  error: 8000,
};

const DEFAULT_TITLES = {
  success: "Success",
  create: "Created",
  update: "Updated",
  delete: "Deleted",
  info: "Info",
  warning: "Warning",
  error: "Error",
};

let toasts = [];
let nextId = 1;
const listeners = new Set();
const timers = new Map(); // id -> { timer, remaining, startedAt, paused }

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
  const entry = timers.get(id);
  if (entry?.timer) clearTimeout(entry.timer);
  timers.delete(id);
  const next = toasts.filter((toast) => toast.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

function schedule(id, delay) {
  const timer = setTimeout(() => dismissToast(id), delay);
  timer.unref?.();
  timers.set(id, { timer, remaining: delay, startedAt: Date.now(), paused: false });
}

/** Pause a toast's dismissal timer (e.g. on hover/focus). */
export function pauseToast(id) {
  const entry = timers.get(id);
  if (!entry || entry.paused || !entry.timer) return;
  clearTimeout(entry.timer);
  const elapsed = Date.now() - entry.startedAt;
  const remaining = Math.max(0, entry.remaining - elapsed);
  timers.set(id, { ...entry, timer: null, remaining, paused: true });
}

/** Resume a paused toast's dismissal timer from the remaining duration. */
export function resumeToast(id) {
  const entry = timers.get(id);
  if (!entry || !entry.paused) return;
  const timer = setTimeout(() => dismissToast(id), entry.remaining);
  timer.unref?.();
  timers.set(id, { ...entry, timer, startedAt: Date.now(), paused: false });
}

/**
 * Show a toast.
 *
 * @param {string} message        what happened
 * @param {object} [options]
 * @param {"success"|"error"|"warning"|"info"} [options.type="success"]
 * @param {number} [options.duration]  ms before it disappears
 * @param {string} [options.key]   a toast with the same key REPLACES the
 *                                  previous one, so one user action can
 *                                  never stack two result notifications
 * @param {string} [options.title] emphasized title (defaults by type)
 */
export function showToast(message, options = {}) {
  const text = String(message ?? "").trim();
  if (!text) return null;

  const { type = "success", key = null } = options;
  const duration = options.duration ?? TOAST_DURATION[type] ?? TOAST_DURATION.success;
  const id = nextId++;

  if (key) {
    const replaced = toasts.filter((toast) => toast.key === key);
    for (const t of replaced) {
      const entry = timers.get(t.id);
      if (entry?.timer) clearTimeout(entry.timer);
      timers.delete(t.id);
    }
  }

  const kept = key ? toasts.filter((toast) => toast.key !== key) : toasts;
  toasts = [
    ...kept,
    {
      id,
      message: text,
      type,
      key,
      duration,
      title: options.title ?? DEFAULT_TITLES[type] ?? DEFAULT_TITLES.success,
    },
  ];

  schedule(id, duration);
  emit();
  return id;
}

/** Compact confirmation that an operation succeeded. */
export function showSuccess(message, options = {}) {
  return showToast(message, { ...options, type: "success" });
}

/** Compact report that an operation failed. */
export function showError(message, options = {}) {
  return showToast(message, { ...options, type: "error" });
}

/** Compact warning notification. */
export function showWarning(message, options = {}) {
  return showToast(message, { ...options, type: "warning" });
}

/** Compact informational notification. */
export function showInfo(message, options = {}) {
  return showToast(message, { ...options, type: "info" });
}

/** Compact notification for a successfully created record. */
export function showCreate(message, options = {}) {
  return showToast(message, { ...options, type: "create" });
}

/** Compact notification for a successfully updated record. */
export function showUpdate(message, options = {}) {
  return showToast(message, { ...options, type: "update" });
}

/** Compact notification for a successfully deleted record. */
export function showDelete(message, options = {}) {
  return showToast(message, { ...options, type: "delete" });
}