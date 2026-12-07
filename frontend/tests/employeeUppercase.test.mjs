import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  toUpperText,
  upperTextValue,
  upperTextFields,
  upperOptions,
} from "../src/utils/nameFormat.js";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

test("toUpperText uppercases displayed employee values", () => {
  assert.equal(toUpperText("March 18, 2002"), "MARCH 18, 2002");
  assert.equal(toUpperText("baguio city"), "BAGUIO CITY");
  assert.equal(toUpperText(null), "");
});

test("upperTextValue only transforms free-text employee data", () => {
  assert.equal(upperTextValue("birthplace", "baguio city"), "BAGUIO CITY");
  assert.equal(upperTextValue("eligibility", "administrative aide vi"), "ADMINISTRATIVE AIDE VI");
  assert.equal(upperTextValue("position", "clerk ii"), "CLERK II");
  assert.equal(upperTextValue("firstName", "juan"), "JUAN");
  // Enum values, email, phone, TIN and dates must stay canonical for the API.
  assert.equal(upperTextValue("sex", "Female"), "Female");
  assert.equal(upperTextValue("civil_status", "Married"), "Married");
  assert.equal(upperTextValue("citizenship", "Filipino"), "Filipino");
  assert.equal(upperTextValue("employment_status_name", "Job Order"), "Job Order");
  assert.equal(upperTextValue("email", "Juan@Example.com"), "Juan@Example.com");
  assert.equal(upperTextValue("tin", "129-687-942-000"), "129-687-942-000");
  assert.equal(upperTextValue("date_of_birth", "2002-03-18"), "2002-03-18");
});

test("residential_address is uppercased in profile drafts and payloads", () => {
  assert.equal(
    upperTextValue("residential_address", "123 main street"),
    "123 MAIN STREET",
  );
  assert.equal(
    upperTextFields({ residential_address: "123 main street" }).residential_address,
    "123 MAIN STREET",
  );
  assert.equal(
    upperTextValue("residentialAddress", "123 main street"),
    "123 MAIN STREET",
  );
});

test("upperTextFields normalizes a whole record without touching enums", () => {
  assert.deepEqual(
    upperTextFields({
      first_name: "juan",
      birthplace: "baguio city",
      sex: "Female",
      email: "Juan@Example.com",
    }),
    {
      first_name: "JUAN",
      birthplace: "BAGUIO CITY",
      sex: "Female",
      email: "Juan@Example.com",
    },
  );
});

test("upperOptions uppercases labels but keeps stored values", () => {
  assert.deepEqual(
    upperOptions([{ value: "Married", label: "Married" }]),
    [{ value: "Married", label: "MARRIED" }],
  );
});

test("Add forms uppercase free text and dropdown labels", () => {
  for (const file of ["../src/components/plantilla/Addform.jsx", "../src/components/contracts/ContractServiceAddForm.jsx"]) {
    const source = read(file);
    assert.match(source, /upperTextValue\(name,/, `${file} handleChange`);
    assert.match(source, /upperTextFields\(data\)/, `${file} draft restore`);
    assert.match(source, /options=\{upperOptions\(/, `${file} dropdowns`);
    assert.doesNotMatch(source, /upperNameValue\(/, `${file} old name-only helper`);
  }
});

test("shared edit form and sex toggle render employee data uppercase", () => {
  const personal = read("../src/components/employees/PersonalInfoForm.jsx");
  assert.match(personal, /upperTextValue\(field, value\)/);
  assert.match(personal, /upperTextValue\(field, event\.target\.value\)/);
  assert.match(personal, /options: upperOptions\(CIVIL_STATUS_OPTIONS\)/);
  assert.match(personal, /options: upperOptions\(CITIZENSHIP_OPTIONS\)/);
  const sexRadio = read("../src/components/ui/SexRadio.jsx");
  assert.match(sexRadio, />\s*MALE\s*</);
  assert.match(sexRadio, />\s*FEMALE\s*</);
  assert.match(sexRadio, /onSelect\(name, value === "Male" \? "" : "Male"\)/);
});

test("profile cards uppercase values while labels, placeholders and emails opt out", () => {
  const infoRow = read("../src/styles/components/InfoRow.css");
  assert.match(infoRow, /\.employee-profile \.info-value\s*\{[^}]*text-transform:\s*uppercase/);
  assert.match(infoRow, /\.employee-profile \.info-value \.not-specified/);
  assert.match(infoRow, /\.employee-profile \.info-value \.plain-case/);
  const headerStyles = read("../src/styles/pages/EmployeeProfile.css");
  assert.match(headerStyles, /\.profile-header-card--employee \.profile-position/);
  assert.match(headerStyles, /\.profile-header-card--contract \.profile-meta span/);
  assert.match(read("../src/pages/EmployeeProfile.jsx"), /className="plain-case"/);
  assert.match(read("../src/pages/ContractServiceProfile.jsx"), /className="plain-case"/);
});
