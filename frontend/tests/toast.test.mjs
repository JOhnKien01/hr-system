import test from "node:test";
import assert from "node:assert/strict";

import {
  TOAST_DURATION,
  dismissToast,
  showError,
  showSuccess,
  subscribeToasts,
} from "../src/utils/toast.js";

test("success toasts last 4s and error toasts 8s", () => {
  assert.equal(TOAST_DURATION.success, 4000);
  assert.equal(TOAST_DURATION.info, 4000);
  assert.equal(TOAST_DURATION.warning, 7000);
  assert.equal(TOAST_DURATION.error, 8000);
});

test("a toast with the same key replaces the previous one", () => {
  const seen = [];
  const unsubscribe = subscribeToasts((toasts) =>
    seen.push(toasts.map((toast) => toast.message)),
  );

  const first = showSuccess("Saved.", { key: "save" });
  showSuccess("Saved again.", { key: "save" });
  showError("", { key: "save" }); // empty messages never reach the stack

  unsubscribe();
  dismissToast(first);

  assert.deepEqual(seen.at(-1), ["Saved again."]);
});
