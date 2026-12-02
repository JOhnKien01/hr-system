import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(
    fileURLToPath(new URL(relPath, import.meta.url)),
    "utf8",
  );

test("PersonalInfoForm offers the maiden name section for any female", () => {
  const source = read("../src/components/PersonalInfoForm.jsx");

  // The structured parts are the only maiden-name fields the form edits.
  assert.doesNotMatch(source, /maiden_name:\s*\{\s*label:/);
  assert.match(source, /maiden_first_name:\s*\{\s*label:\s*"Maiden First Name"/);
  // ...and the shared rule decides visibility from Sex, not civil status.
  assert.match(source, /showMaidenName\(values\)/);
  assert.match(
    source,
    /const MAIDEN_FIELDS = new Set\(\[[\s\S]*?"maiden_last_name",[\s\S]*?\]\);/,
  );
});

test("Maiden Name sits below Full Name in both profile pages", () => {
  for (const page of ["EmployeeProfile.jsx", "ContractServiceProfile.jsx"]) {
    const source = read(`../src/pages/${page}`);

    // The edit form list carries suffix, then maiden fields, right after the
    // primary name fields.
    assert.match(
      source,
      /"last_name",\s*\n\s*"first_name",\s*\n\s*"middle_name",\s*\n\s*"suffix_name",\s*\n\s*"maiden_(first_name|middle_name|last_name)",\s*\n/,
      `${page}: name fields are not in Last/First/Middle/Suffix/maiden order`,
    );

    // The view-mode row renders right below Full Name.
    const fullNameIndex = source.indexOf('label="Full Name"');
    const maidenIndex = source.indexOf('label="Maiden Name"');
    assert.notEqual(fullNameIndex, -1, `${page}: Full Name view row missing`);
    assert.notEqual(maidenIndex, -1, `${page}: Maiden Name view row missing`);
    assert.ok(maidenIndex > fullNameIndex, `${page}: Maiden Name is not below Full Name`);
  }
});

test("Add Employee form (Addform) offers Maiden Name for any female", () => {
  const source = read("../src/components/Addform.jsx");

  // State carries the values so they survive hiding.
  assert.match(source, /maidenLastName:\s*""/);
  assert.match(source, /maidenFirstName:\s*""/);
  assert.match(source, /maidenMiddleName:\s*""/);
  // Suffix is its own optional field next to the name fields.
  assert.match(source, /suffixName:\s*""/);
  assert.match(source, /name="suffixName"/);
  // Visibility comes from the shared female rule, not from Married.
  assert.match(source, /showMaidenName\(formData\)/);
  assert.doesNotMatch(source, /formData\.civilStatus === "Married" && formData\.sex === "Female"/);
  assert.match(source, /label="Maiden Last Name"/);
  assert.match(source, /name="maidenLastName"/);
  // Auto-population of Maiden First Name from Current First Name.
  assert.match(source, /name === "firstName" && !maidenFirstNameTouched/);
  assert.match(source, /next = \{ \.\.\.next, maidenFirstName: value \}/);
  // Expand/collapse labels.
  assert.match(source, /\+ Add maiden name \(optional\)/);
  assert.match(source, /− Hide maiden name \(optional\)/);
});

test("Validation utilities carry maiden name end to end", () => {
  const validation = read("../src/utils/validation.js");
  assert.match(validation, /maidenLastName:\s*"Maiden last name"/);
  assert.match(validation, /case "middleName":\s*\n\s*case "maidenLastName":/);
  assert.match(validation, /maiden_last_name:\s*"maidenLastName"/);
});

test("Backend derives maiden_name from the three parts instead of storing it", () => {
  const controller = read("../../backend/controllers/employeeController.js");

  // Both GET queries expose the parts joined as `maiden_name`.
  assert.match(
    controller,
    /const MAIDEN_FULL_NAME_SQL = `CONCAT_WS\(' ', NULLIF\(p\.maiden_first_name, ''\)/,
  );
  assert.equal((controller.match(/\$\{MAIDEN_FULL_NAME_SQL\},/g) || []).length, 2);
  // Official PUT writes the parts only; the single column no longer exists.
  assert.match(controller, /maiden_first_name = \?, maiden_middle_name = \?, maiden_last_name = \?/);
  assert.doesNotMatch(controller, /maiden_name = \?/);
  // Contract PUT never whitelists the removed column.
  assert.doesNotMatch(controller, /key: 'maiden_name', column: 'maiden_name'/);

  const validators = read("../../backend/middleware/validators.js");
  assert.doesNotMatch(validators, /'maiden_name'/);
});
