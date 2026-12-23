import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const modal = readFileSync(
  new URL("components/leave/LeaveDateSelection.jsx", root),
  "utf8"
);
const calendar = readFileSync(
  new URL("components/leave/LeaveCalendar.jsx", root),
  "utf8"
);
const sidebar = readFileSync(
  new URL("components/leave/LeaveParticularSidebar.jsx", root),
  "utf8"
);
const item = readFileSync(
  new URL("components/leave/LeaveParticularItem.jsx", root),
  "utf8"
);
const util = readFileSync(new URL("utils/leaveParticulars.js", root), "utf8");
const modalCss = readFileSync(
  new URL("styles/components/LeaveDateSelection.css", root),
  "utf8"
);
const calendarCss = readFileSync(
  new URL("styles/components/LeaveCalendar.css", root),
  "utf8"
);
const sidebarCss = readFileSync(
  new URL("styles/components/LeaveParticularSidebar.css", root),
  "utf8"
);

test("the modal renders one shared calendar and one particulars sidebar", () => {
  assert.equal((modal.match(/<LeaveCalendar\b/g) || []).length, 1);
  assert.equal((modal.match(/<LeaveParticularSidebar\b/g) || []).length, 1);
  // The old per-category calendar loop is gone.
  assert.doesNotMatch(modal, /applicable\.map/);
  assert.doesNotMatch(modal, /leave-date-selection-grid/);
  // Single-column layout: calendar full width, particulars below.
  assert.match(modalCss, /\.leave-date-selection-body \{[^}]*display: flex;/);
  assert.match(modalCss, /\.leave-date-selection-body \{[^}]*flex-direction: column;/);
  assert.match(modalCss, /\.leave-date-selection-calendar-column \{[^}]*width: 100%;/);
  assert.match(sidebarCss, /\.leave-particular-sidebar \{[^}]*width: 100%;/);
  // It is an anchored popover, not a dimmed modal: fixed position next to its
  // trigger, no overlay and no backdrop blur, sized to the compact window.
  assert.match(modalCss, /\.leave-date-selection-popover \{[^}]*position: fixed;/);
  assert.match(modalCss, /width: min\(860px, calc\(100vw - 20px\)\);/);
  // Compact scale: day cells stay small so the popover does not dominate.
  assert.match(calendarCss, /\.leave-calendar-day \{[^}]*height: 30px;/);
  assert.doesNotMatch(modalCss, /backdrop-filter/);
  assert.doesNotMatch(modalCss, /leave-date-selection-overlay/);
  assert.match(modal, /anchorEl/);
  assert.doesNotMatch(modal, /aria-modal/);
  // With no entered leave amount there is nothing to pick dates for: the
  // calendar is hidden and only the sidebar remains.
  assert.match(modal, /const hasCalendar = calendarItems\.length > 0;/);
  assert.match(modal, /\{hasCalendar \? \(/);
  assert.match(modalCss, /\.leave-date-selection-popover--sidebar-only \{[^}]*width: min\(360px/);
});

test("each leave particular keeps one distinct color", () => {
  const colors = [...util.matchAll(/color: "(#[0-9a-f]{6})"/g)].map(
    (match) => match[1]
  );
  assert.equal(colors.length, 7);
  assert.equal(new Set(colors).size, 7);
  // The shared palette: FL/ML blue, SL green, SPL purple, WL amber, Others slate.
  assert.match(util, /short: "FL\/ML"[\s\S]*?color: "#2563eb"/);
  assert.match(util, /short: "SL"[\s\S]*?color: "#16a34a"/);
  assert.match(util, /short: "SPL"[\s\S]*?color: "#9333ea"/);
  assert.match(util, /short: "WL"[\s\S]*?color: "#d97706"/);
  assert.match(util, /short: "Others"[\s\S]*?color: "#64748b"/);
  // Selected dates are painted with the owning category's color.
  assert.match(calendar, /"--leave-day-color": ownerMeta\.color/);
  assert.match(
    calendarCss,
    /\.leave-calendar-day\.is-selected \{[^}]*background: color-mix\(in srgb, var\(--leave-day-color/
  );
  assert.match(item, /"--leave-particular-color": particular\.color/);
});

test("the sidebar is a list of compact selection buttons", () => {
  // A single button per category: dot, abbreviation, amount, progress.
  assert.match(item, /className=\{`leave-particular-item\$\{active \? " is-active" : ""\}/);
  assert.equal((item.match(/<textarea/g) || []).length, 0);
  assert.equal((item.match(/<button/g) || []).length, 1);
  assert.match(item, /leave-particular-item-progress/);
  assert.match(item, /\{count\}\/\{required\}/);
  // The old expanded cards and their date chips are gone.
  assert.doesNotMatch(sidebarCss, /leave-particular-item-dates|leave-particular-item-date\b/);
  assert.doesNotMatch(sidebarCss, /leave-particular-item-remarks/);
  // Active button keeps a colored border/tint.
  assert.match(sidebarCss, /\.leave-particular-item\.is-active \{[^}]*border-color:/);
});

test("only categories with an entered amount are selectable", () => {
  assert.match(util, /export function particularAmount/);
  assert.match(util, /export function requiredDateCount/);
  assert.match(util, /Math\.ceil\(particularAmount\(draft, key\)\)/);
  // Sidebar items are derived from the amounts, never a fixed list.
  assert.match(modal, /requiredDateCount\(draft \|\| \{\}, particular\.key\) > 0/);
  assert.doesNotMatch(sidebar, /vlFlDays|slDays|splDays|wlDays/);
});

test("the active category limits how many dates can be selected", () => {
  assert.match(
    modal,
    /activeItem\.selected\.length >= activeItem\.required/
  );
  assert.match(modal, /Selection limit reached: \$\{activeItem\.required\} of \$\{activeItem\.required\} days\./);
  // Excess selections block Save until they are removed.
  assert.match(modal, /const excessCount = calendarItems\.reduce/);
  assert.match(modal, /disabled=\{disabled \|\| !allValid\}/);
});

test("the same date cannot be assigned to two categories", () => {
  assert.match(modal, /const duplicateOwnerOf = \(iso, ignoreKey\) =>/);
  assert.match(modal, /is already assigned to \$\{owner\.short\}/);
  assert.match(modal, /particular\.calendar &&/);
  // Previous categories keep their dates when another is selected.
  assert.match(modal, /return \{ \.\.\.previous, \[activeKey\]: \[\.\.\.next\]\.sort\(\) \}/);
});

test("Others uses a text field and never the calendar", () => {
  assert.match(util, /key: "othersDays"[\s\S]*?calendar: true/);
  assert.match(calendar, /if \(!META_BY_KEY\[key\]\?\.calendar\) return;/);
  assert.match(sidebar, /leave-particular-others/);
  assert.match(sidebar, /onChange=\{\(event\) => others\.onChange\?\.\(event\.target\.value\.toUpperCase\(\)\)\}/);
  // Its text travels with the save payload.
  assert.match(modal, /onChange\?\.\("othersDays", othersText\.toUpperCase\(\)\)/);
});

test("the calendar is pinned to the ledger month", () => {
  assert.match(calendar, /const inLedgerMonth = year === ledgerYear && month === ledgerMonth;/);
  assert.match(calendar, /disabled=\{disabled \|\| outOfPeriod\}/);
  assert.match(modal, /ledgerMonthYear\(draft \|\| \{\}\)/);
  assert.match(modal, /setViewMonth\(month\)/);
  assert.match(modal, /canPrevMonth=\{false\}/);
  assert.match(modal, /canNextMonth=\{false\}/);
});

test("one shared remarks box replaces the per-category textareas", () => {
  assert.match(util, /export const SHARED_REMARKS_KEY = "general";/);
  assert.match(modal, /SHARED_REMARKS_KEY/);
  assert.match(modal, /const \[localRemarks, setLocalRemarks\] = useState/);
  assert.match(modal, /onChange\?\.\("particularRemarks", localRemarks\)/);
  // The existing payload shape is preserved (one object, extra key).
  assert.match(sidebar, />Remarks \(Optional\)</);
  assert.equal((sidebar.match(/<textarea/g) || []).length, 0);
  assert.equal((sidebar.match(/<AutoGrowTextarea/g) || []).length, 2);
  // Only the sidebar holds the single remarks field; buttons stay compact.
  assert.match(sidebarCss, /\.leave-particular-remarks textarea \{/);
});
