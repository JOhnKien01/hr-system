import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(
    fileURLToPath(new URL(relPath, import.meta.url)),
    "utf8",
  );

test("PersonalInfoForm renders maiden_name only when civil status is Married", () => {
  const source = read("../src/components/PersonalInfoForm.jsx");

  // Field is registered next to the other name fields...
  assert.match(source, /maiden_name:\s*\{\s*label:\s*"Maiden Name"/);
  // ...and skipped when the civil status (either page's key) is not Married.
  assert.match(
    source,
    /field === "maiden_name"[\s\S]{0,400}?civilStatus !== "Married"[\s\S]{0,80}return null/,
  );
});

test("Maiden Name sits below Civil Status in both profile pages", () => {
  for (const page of ["EmployeeProfile.jsx", "ContractServiceProfile.jsx"]) {
    const source = read(`../src/pages/${page}`);

    // The edit form list carries the field right after the civil status key.
    assert.match(
      source,
      /"civil_status(_code)?",\s*\n\s*"maiden_(first_name|middle_name|last_name)",\s*\n/,
      `${page}: maiden_name missing from the personal fields list`,
    );

    // The view-mode row renders only for Married civil status.
    assert.match(
      source,
      /<EditableRow readOnly label="Maiden Name"/,
      `${page}: Maiden Name view row missing or unconditioned`,
    );
  }
});

test("Add Employee form (Addform) conditionally renders Maiden Name", () => {
  const source = read("../src/components/Addform.jsx");

  // State carries the values so they survive hiding.
  assert.match(source, /maidenLastName:\s*""/);
  assert.match(source, /maidenFirstName:\s*""/);
  assert.match(source, /maidenMiddleName:\s*""/);
  // Field is gated on Married and appears right after the Civil Status field.
  assert.match(source, /formData\.civilStatus === "Married" && formData\.sex === "Female" && \(/);
  assert.match(source, /label="Maiden Last Name"/);
  assert.match(source, /name="maidenLastName"/);
  // Auto-population of Maiden First Name from Current First Name.
  assert.match(source, /name === "firstName" && !maidenFirstNameTouched/);
  assert.match(source, /next = \{ \.\.\.next, maidenFirstName: value \}/);
  // Expand/collapse labels.
  assert.match(source, /\+ Add maiden name \(Optional\)/);
  assert.match(source, /− Hide maiden name \(Optional\)/);
});

test("Validation utilities carry maiden name end to end", () => {
  const validation = read("../src/utils/validation.js");
  assert.match(validation, /maidenLastName:\s*"Maiden last name"/);
  assert.match(validation, /case "middleName":\s*\n\s*case "maidenLastName":/);
  assert.match(validation, /maiden_last_name:\s*"maidenLastName"/);
});

test("Backend persists maiden_name on both update endpoints", () => {
  const controller = read("../../backend/controllers/employeeController.js");

  // Official PUT writes the column (nullable: empty string -> NULL).
  assert.match(controller, /maiden_first_name = \?, maiden_middle_name = \?, maiden_last_name = \?/);
  // Contract PUT whitelists the column.
  assert.match(controller, /key: 'maiden_name', column: 'maiden_name'/);
  // Both GET queries return it.
  assert.match(controller, /p\.first_name, p\.middle_name, p\.maiden_name, p\.last_name/);
  assert.match(controller, /p\.civil_status, p\.maiden_name, p\.citizenship/);

  const validators = read("../../backend/middleware/validators.js");
  assert.match(validators, /optionalNameRule\('maiden_name', 'Maiden name'\)/);
});
