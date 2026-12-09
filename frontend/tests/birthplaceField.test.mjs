import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(
    fileURLToPath(new URL(relPath, import.meta.url)),
    "utf8",
  );

test("Add Employee form carries the optional Birthplace field", () => {
  const source = read("../src/components/plantilla/Addform.jsx");

  // Optional field lives in the form state and submits through buildPayload.
  assert.match(source, /birthplace:\s*""/);
  assert.match(source, /label="Birthplace \(Optional\)"/);
  assert.match(source, /name="birthplace"/);
  assert.match(source, /maxLength=\{255\}/);
  assert.match(source, /error=\{fieldErrors\.birthplace\}/);
});

test("PersonalInfoForm registers the Birthplace control", () => {
  const source = read("../src/components/employees/PersonalInfoForm.jsx");

  assert.match(source, /birthplace:\s*\{\s*label:\s*"Birthplace",\s*control:\s*"text"\s*\}/);
});

test("Profile pages render Birthplace below Date of Birth", () => {
  for (const page of ["EmployeeProfile.jsx", "ContractServiceProfile.jsx"]) {
    const source = read(`../src/pages/${page}`);

    // Edit form list carries the field right after the date_of_birth key.
    assert.match(
      source,
      /"date_of_birth",\s*\r?\n\s*"birthplace",/,
      `${page}: birthplace missing from the personal fields list`,
    );

    // The view-mode row renders the saved birthplace value.
    assert.match(
      source,
      /<EditableRow[^>]*label="Birthplace"/,
      `${page}: Birthplace view row missing`,
    );
  }
});

test("Validation utilities carry the optional Birthplace field", () => {
  const validation = read("../src/utils/validation.js");
  const contractValidation = read("../src/utils/contractValidation.js");

  assert.match(validation, /birthplace:\s*"Birthplace \(Optional\)"/);
  assert.match(validation, /case "birthplace": \{/);
  assert.match(validation, /VALIDATION_ORDER/);
  assert.match(
    validation,
    /case "birthplace":\s*\{\s*\r?\n\s*\/\/ Optional — only sanity-check the value when one is provided\.\s*\r?\n\s*if \(!trimmed\) return "";/,
  );

  assert.match(contractValidation, /birthplace:\s*"Birthplace \(Optional\)"/);
  assert.match(contractValidation, /case "birthplace":/);
});
