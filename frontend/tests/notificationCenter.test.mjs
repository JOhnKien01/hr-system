import assert from "node:assert/strict";
import test from "node:test";

import {
  filterNotifications,
  emptyStateCopy,
  getNotificationTarget,
} from "../src/utils/notificationCenter.js";

const all = [
  { id: 1, type: "birthday", read: false },
  { id: 2, type: "retirement", read: true },
  { id: 3, type: "contract_expiration", read: false },
];
const archived = [
  { id: 9, type: "birthday", read: true, archived: true },
  { id: 10, type: "suspension_ended", read: false, archived: true },
];

test("the All tab shows every non-archived notification, read and unread", () => {
  const result = filterNotifications({ all, archived, tab: "all" });
  assert.deepEqual(result, all);
});

test("the Unread tab shows only unread active notifications", () => {
  const result = filterNotifications({ all, archived, tab: "unread" });
  assert.deepEqual(
    result,
    all.filter((n) => !n.read)
  );
  assert.ok(!result.some((n) => n.read));
});

test("the Archived tab shows only the user's archived list", () => {
  const result = filterNotifications({ all, archived, tab: "archived" });
  assert.deepEqual(result, archived);
  // Archived rows are outside All — active lists exclude arch_ived rows.
  assert.ok(!filterNotifications({ all, archived, tab: "all" }).some((n) => n.archived));
});

test("the Category filter narrows the tab list to the notification type", () => {
  assert.deepEqual(
    filterNotifications({ all: [all[0]], archived: [], tab: "all", category: "birthday" }),
    [all[0]]
  );
  assert.deepEqual(
    filterNotifications({ all, archived, tab: "all", category: "suspension_ended" }),
    []
  );
  assert.deepEqual(
    filterNotifications({ all, archived, tab: "archived", category: "birthday" }),
    [archived[0]]
  );
  assert.deepEqual(
    filterNotifications({ all, archived, tab: "unread", category: "birthday" }),
    [all[0]]
  );
});

test("each tab has its own empty-state copy", () => {
  assert.notEqual(emptyStateCopy("all").title, emptyStateCopy("archived").title);
  assert.ok(emptyStateCopy("unread").title);
  assert.notEqual(emptyStateCopy("nope").title, emptyStateCopy("archived").title);
});

test("click-through routing follows the notification type", () => {
  assert.deepEqual(
    getNotificationTarget({ type: "birthday", related_personnel_id: 5 }),
    { path: "/employee/5", state: { tab: "personal" } }
  );
  assert.deepEqual(
    getNotificationTarget({ type: "suspension_ended", related_personnel_id: 5 }),
    { path: "/employee/5", state: { tab: "suspension" } }
  );
  assert.deepEqual(
    getNotificationTarget({ type: "birthday", personnel: [{ personnel_id: 8 }] }),
    { path: "/employee/8", state: { tab: "personal" } }
  );
  assert.deepEqual(
    getNotificationTarget({ type: "optional_retirement", personnel: [{ personnel_id: 8 }] }),
    { path: "/employee/8" }
  );
  assert.deepEqual(
    getNotificationTarget({ type: "optional_retirement" }),
    { path: "/employees", state: { filter: "optional_retirement" } }
  );
  assert.deepEqual(getNotificationTarget({ type: "retirement" }), { path: "/employees/state/archived" });
  assert.deepEqual(getNotificationTarget({ type: "contract_ended" }), { path: "/contract-of-service" });
  assert.deepEqual(
    getNotificationTarget({ type: "system_maintenance", related_personnel_id: 3 }),
    { path: "/employee/3", state: { tab: "personal" } }
  );
  assert.equal(getNotificationTarget({ type: "system_maintenance" }), null);
  assert.equal(getNotificationTarget(null), null);
});
