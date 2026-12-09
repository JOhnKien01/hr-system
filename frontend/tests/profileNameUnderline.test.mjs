import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const styles = read("../src/styles/pages/EmployeeProfile.css");
const employeeHeader = read("../src/components/employees/ProfileHeader.jsx");
const contractHeader = read("../src/components/contracts/ContractServiceProfileHeader.jsx");

test("Plantilla name text is centered on the group-width underline", () => {
  // The name fills the group, so its border-bottom spans the badge width.
  assert.match(
    styles,
    /\.profile-header-card--employee \.profile-name-group\s*\{[^}]*align-items:\s*stretch/,
  );
  assert.match(
    styles,
    /\.profile-header-card--employee \.profile-name-part\s*\{[^}]*text-align:\s*center/,
  );
  // The generic group keeps its old alignment; only the scoped rule changes it.
  assert.match(styles, /\.profile-name-group\s*\{[^}]*align-items:\s*flex-start/);
});

test("Plantilla badges keep natural width and center under the underline", () => {
  assert.match(
    styles,
    /\.profile-header-card--employee \.profile-name-badge\s*\{[^}]*align-self:\s*center/,
  );
  // Generic badge styling (padding, radius, label font) is unchanged.
  assert.match(styles, /\.profile-name-badge\s*\{[^}]*padding:\s*2px 10px/);
  assert.match(styles, /\.profile-name-badge\s*\{[^}]*border-radius:\s*999px/);
});

test("each header opts into its own scoped underline rule", () => {
  assert.match(employeeHeader, /profile-header-card--employee/);
  assert.match(contractHeader, /profile-header-card--contract/);
  assert.doesNotMatch(contractHeader, /profile-header-card--employee/);
  assert.doesNotMatch(employeeHeader, /profile-header-card--contract/);
});

test("Last Name badge is blue on both profile headers", () => {
  const blueBadge =
    /profile-name-badge--blue\b[\s\S]{0,200}?profile-name-dot--blue\b[\s\S]{0,40}?Last Name/;
  assert.match(employeeHeader, blueBadge);
  assert.match(contractHeader, blueBadge);
  assert.match(styles, /\.profile-name-badge--blue\s*\{[^}]*rgba\(59, 130, 246/);
  assert.match(styles, /\.profile-name-dot--blue\s*\{[^}]*#3b82f6/);
});

test("Last Name underline is blue on both profile headers", () => {
  const blueUnderline = /profile-name-part--blue-underline\b[\s\S]{0,500}?Last Name/;
  assert.match(employeeHeader, blueUnderline);
  assert.match(contractHeader, blueUnderline);
  assert.match(styles, /\.profile-name-part--blue-underline\s*\{[^}]*#3b82f6/);
});

test("COS/JO names center on group-width underlines with natural-width badges", () => {
  assert.match(
    styles,
    /\.profile-header-card--contract \.profile-name-group\s*\{[^}]*align-items:\s*stretch/,
  );
  assert.match(
    styles,
    /\.profile-header-card--contract \.profile-name-part\s*\{[^}]*text-align:\s*center/,
  );
  assert.match(
    styles,
    /\.profile-header-card--contract \.profile-name-badge\s*\{[^}]*align-self:\s*center/,
  );
  // COS/JO keeps its existing badge font size; only Plantilla uses 9px.
  assert.doesNotMatch(
    styles,
    /\.profile-header-card--contract \.profile-name-badge\s*\{[^}]*font-size/,
  );
});
