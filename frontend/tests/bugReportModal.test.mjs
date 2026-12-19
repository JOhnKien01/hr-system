import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const section = read("components/settings/BugReportSection.jsx");
const css = read("styles/pages/Settings.css");

test("Report a Bug is opened from a button in a modal", () => {
  assert.match(section, /createPortal\(/);
  assert.match(section, /role="dialog"/);
  assert.match(section, /aria-modal="true"/);
  assert.match(section, /className="bug-report-overlay"/);
  assert.match(section, /const \[open, setOpen\] = useState\(false\)/);
  assert.match(section, /onClick=\{openModal\}/);
  assert.match(section, /\{open && createPortal\(/);
  assert.match(css, /\.bug-report-overlay\s*\{/);
  assert.match(css, /\.bug-report-modal\s*\{/);
});

test("sending a bug report succeeds via toast and closes the modal", () => {
  assert.match(section, /showSuccess\(result\?\.message \|\| "Bug report sent\. Thank you\."\)/);
  assert.match(section, /setOpen\(false\);\s*showSuccess/);
});
