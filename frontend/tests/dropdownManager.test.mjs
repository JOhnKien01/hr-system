import assert from "node:assert/strict";
import test from "node:test";

import {
  closeAllDropdowns,
  closeDropdown,
  getActiveDropdownId,
  isDropdownOpen,
  openDropdown,
  subscribeToDropdown,
  toggleDropdown,
} from "../src/utils/dropdownManager.js";

// Every test starts from "nothing open" so the module-level registry does not
// leak state between cases.
const withCleanRegistry = (fn) => () => {
  closeAllDropdowns();
  try {
    fn();
  } finally {
    closeAllDropdowns();
  }
};

test(
  "opening a dropdown closes the previously open one",
  withCleanRegistry(() => {
    openDropdown("civil-status");
    assert.equal(getActiveDropdownId(), "civil-status");
    assert.equal(isDropdownOpen("civil-status"), true);

    openDropdown("citizenship");
    assert.equal(getActiveDropdownId(), "citizenship");
    assert.equal(isDropdownOpen("civil-status"), false);
    assert.equal(isDropdownOpen("citizenship"), true);
  }),
);

test(
  "a stale id cannot close the dropdown that replaced it",
  withCleanRegistry(() => {
    openDropdown("a");
    openDropdown("b");

    // The previous field's outside-click handler can still fire after the new
    // menu opened; it must not take the new menu down with it.
    closeDropdown("a");
    assert.equal(isDropdownOpen("b"), true);

    closeDropdown("b");
    assert.equal(getActiveDropdownId(), null);
  }),
);

test(
  "toggling the active dropdown closes it, and toggling another opens that one",
  withCleanRegistry(() => {
    toggleDropdown("a");
    assert.equal(isDropdownOpen("a"), true);

    toggleDropdown("b");
    assert.equal(isDropdownOpen("a"), false);
    assert.equal(isDropdownOpen("b"), true);

    toggleDropdown("b");
    assert.equal(getActiveDropdownId(), null);
  }),
);

test(
  "subscribers are notified once per change and can unsubscribe",
  withCleanRegistry(() => {
    let notifications = 0;
    const unsubscribe = subscribeToDropdown(() => {
      notifications += 1;
    });

    openDropdown("a");
    assert.equal(notifications, 1);

    // Re-opening the already-active dropdown changes nothing.
    openDropdown("a");
    assert.equal(notifications, 1);

    openDropdown("b");
    assert.equal(notifications, 2);

    closeDropdown("b");
    assert.equal(notifications, 3);

    unsubscribe();
    openDropdown("c");
    assert.equal(notifications, 3);
    assert.equal(isDropdownOpen("c"), true);
  }),
);

test(
  "closeAllDropdowns clears a stale id left by an unmounted field",
  withCleanRegistry(() => {
    openDropdown("gone-with-the-modal");
    closeAllDropdowns();
    assert.equal(getActiveDropdownId(), null);
  }),
);
