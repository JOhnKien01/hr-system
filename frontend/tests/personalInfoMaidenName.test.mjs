import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(
    fileURLToPath(new URL(relPath, import.meta.url)),
    "utf8",
  );

test("PersonalInfoForm makes suffix and maiden name expandable optional controls", () => {
  const source = read("../src/components/employees/PersonalInfoForm.jsx");

  assert.match(source, /hasSuffixValue\(values\)/);
  assert.match(source, /hasMaidenNameValue\(values\)/);
  assert.match(source, /showMaidenName\(values\) && hasMaidenNameValue\(values\)/);
  assert.match(source, /\+ Add suffix \(optional\)/);
  assert.match(source, /− Hide suffix/);
  assert.match(source, /\+ Add maiden name \(optional\)/);
  assert.match(source, /− Hide maiden name/);
  assert.doesNotMatch(source, /maiden_name:\s*\{\s*label:/);
});

test("Maiden name rule requires Female and Married", () => {
  const rule = read("../src/utils/personnelName.js");
  assert.match(rule, /showMaidenName\(values\) \{/);
  assert.match(rule, /values\?\.\s*sex[\s\S]*Female/);
  assert.match(rule, /civilStatus\(values\) === "Married"/);
});

test("Maiden Name sits below Full Name in both profile pages", () => {
  for (const page of ["EmployeeProfile.jsx", "ContractServiceProfile.jsx"]) {
    const source = read(`../src/pages/${page}`);

    assert.match(
      source,
      /"last_name",\s*\n\s*"first_name",\s*\n\s*"middle_name",\s*\n\s*"suffix_name",\s*\n\s*"maiden_(first_name|middle_name|last_name)",\s*\n/,
      `${page}: name fields are not in Last/First/Middle/Suffix/maiden order`,
    );

    const fullNameIndex = source.indexOf('label="Full Name"');
    const maidenIndex = source.indexOf('label="Maiden Name"');
    assert.notEqual(fullNameIndex, -1, `${page}: Full Name view row missing`);
    assert.notEqual(maidenIndex, -1, `${page}: Maiden Name view row missing`);
    assert.ok(maidenIndex > fullNameIndex, `${page}: Maiden Name is not below Full Name`);
  }
});

test("Add Employee form uses expandable suffix and married-female maiden controls", () => {
  const source = read("../src/components/plantilla/Addform.jsx");

  assert.match(source, /suffixExpanded/);
  assert.match(source, /maidenExpanded/);
  assert.match(source, /\+ Add suffix \(optional\)/);
  assert.match(source, /− Hide suffix/);
  assert.match(source, /\+ Add maiden name \(optional\)/);
  assert.match(source, /− Hide maiden name/);
  assert.match(source, /showMaidenName\(formData\)/);
  assert.match(source, /nowFemale && nowMarried/);
  assert.match(source, /name="suffixName"/);
  assert.match(source, /name="maidenLastName"/);
  assert.doesNotMatch(source, /formData\.civilStatus === "Married" && formData\.sex === "Female"/);
});

test("Contract Service add form uses expandable suffix and married-female maiden controls", () => {
  const source = read("../src/components/contracts/ContractServiceAddForm.jsx");

  assert.match(source, /suffixExpanded/);
  assert.match(source, /maidenExpanded/);
  assert.match(source, /\+ Add suffix \(optional\)/);
  assert.match(source, /− Hide suffix/);
  assert.match(source, /showMaidenName\(formData\)/);
  assert.match(source, /name="suffix_name"/);
  assert.match(source, /name="maiden_last_name"/);
});

test("Validation utilities carry maiden name end to end", () => {
  const validation = read("../src/utils/validation.js");
  assert.match(validation, /maidenLastName:\s*"Maiden last name"/);
  assert.match(validation, /case "middleName":\s*\n\s*case "maidenLastName":/);
  assert.match(validation, /maiden_last_name:\s*"maidenLastName"/);
});

test("Backend derives maiden_name from the three parts instead of storing it", () => {
  const controller = read("../../backend/controllers/employeeController.js");

  assert.match(
    controller,
    /const MAIDEN_FULL_NAME_SQL = `CONCAT_WS\(' ', NULLIF\(p\.maiden_first_name, ''\)/,
  );
  assert.equal((controller.match(/\$\{MAIDEN_FULL_NAME_SQL\},/g) || []).length, 2);
  assert.match(controller, /maiden_first_name = \?, maiden_middle_name = \?, maiden_last_name = \?/);
  assert.doesNotMatch(controller, /maiden_name = \?/);
  assert.doesNotMatch(controller, /key: 'maiden_name', column: 'maiden_name'/);

  const validators = read("../../backend/middleware/validators.js");
  assert.doesNotMatch(validators, /'maiden_name'/);
});
