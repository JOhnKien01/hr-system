import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const page = read("pages/SettingsPage.jsx");
const routes = read("routes/index.jsx");
const css = read("styles/pages/Settings.css");

const items = [...page.matchAll(/key: "([^"]+)", label: "([^"]+)"/g)].map(
  ([, key, label]) => [key, label],
);
const groupLabels = [...page.matchAll(/label: "([^"]+)",\s*\n\s*items:/g)].map(
  ([, label]) => label,
);

test("active item comes from the current URL, not a manual state", () => {
  assert.match(page, /useMatch\("\/settings\/:category"\)/);
  assert.match(page, /match\?\.params\.category \?\? "display"/);
  assert.doesNotMatch(page, /useParams/);
  assert.match(page, /isActive = active === key/);
  assert.match(page, /settings-nav-item\$\{isActive \? " settings-nav-item-active" : ""\}/);
});

test("settings groups match the intended purpose and order", () => {
  assert.deepEqual(groupLabels, [
    "General",
    "Account & Security",
    "Data Management",
    "HR Configuration",
  ]);
  assert.deepEqual(items, [
    ["display", "Appearance & Preferences"],
    ["about", "About"],
    ["security", "Security"],
    ["privacy", "Privacy"],
    ["backup-recovery", "Backup & Restore"],
    ["leave-entitlements", "Leave Entitlements"],
    ["retirement", "Retirement & Archiving"],
  ]);
  assert.doesNotMatch(page, /key: "system"/);
  for (const removed of ["general-system", "regional-date", "application-config", "maintenance"]) {
    assert.doesNotMatch(page, new RegExp(`key: "${removed}"`));
  }
});

test("every sidebar entry has a route and planned pages reuse the coming-soon body", () => {
  for (const [key] of items) {
    assert.match(routes, new RegExp(`path: "${key}"`));
  }
  const privacyStart = routes.indexOf('path: "privacy"');
  assert.ok(privacyStart >= 0, "privacy route is missing");
  assert.match(routes.slice(privacyStart, privacyStart + 400), /<SettingsComingSoon/);
  for (const removed of ["general-system", "regional-date", "application-config", "maintenance"]) {
    assert.doesNotMatch(routes, new RegExp(`path: "${removed}"`));
  }
  assert.match(routes, /path: "system",\s*element: <Navigate to="display" replace \/>/);
});

<<<<<<< HEAD
=======
test("Backup & Restore is admin-only in the nav and in the router", () => {
  assert.match(page, /const isAdmin = account\?\.role === "admin"/);
  assert.match(page, /group\.items\.filter\(\(item\) => isAdmin \|\| item\.key !== "backup-recovery"\)/);
  const start = routes.indexOf('path: "backup-recovery"');
  assert.match(routes.slice(Math.max(0, start - 300), start), /element: <AdminRoute \/>/);
});

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
test("selection stays blue and the nav remains scannable on small screens", () => {
  const activeRule = css.slice(
    css.indexOf(".settings-nav-item-active"),
    css.indexOf(".settings-nav-icon"),
  );
  assert.match(activeRule, /--primary-color/);
  assert.match(activeRule, /--primary-light/);
  assert.match(css, /\.settings-nav-group \+ \.settings-nav-group \{\s*border-top:/);
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*minmax\(220px, 1fr\)/);
});
