import test from "node:test";
import assert from "node:assert/strict";

import {
  profileFileName,
  personalFileName,
  serviceRecordFileName,
  suspensionRecordsFileName,
} from "../src/utils/employeeExport.js";

const EMPLOYEE = {
  employee_id: 1234,
  first_name: "Juan",
  last_name: "Dela Cruz",
};

const DATE = /_\d{4}-\d{2}-\d{2}\./;

test("single-employee export files are named after the employee, not the id", () => {
  assert.match(profileFileName(EMPLOYEE, "pdf"), /^Juan_Dela_Cruz_Profile/);
  assert.match(personalFileName(EMPLOYEE, "csv"), /^Juan_Dela_Cruz_Personal_Information/);
  assert.match(
    suspensionRecordsFileName(EMPLOYEE, "pdf"),
    /^Juan_Dela_Cruz_Suspension_Records/,
  );
  // The Service Record export already used the name; it stays that way.
  assert.equal(serviceRecordFileName(EMPLOYEE, "xlsx"), "Juan_Dela_Cruz_Service_Records.xlsx");
});

test("no export file name carries the employee id when a name is on file", () => {
  const names = [
    profileFileName(EMPLOYEE, "pdf"),
    personalFileName(EMPLOYEE, "csv"),
    personalFileName(EMPLOYEE, "xlsx"),
    personalFileName(EMPLOYEE, "pdf"),
    serviceRecordFileName(EMPLOYEE, "csv"),
    serviceRecordFileName(EMPLOYEE, "pdf"),
    suspensionRecordsFileName(EMPLOYEE, "csv"),
    suspensionRecordsFileName(EMPLOYEE, "pdf"),
  ];
  for (const name of names) {
    assert.ok(!name.includes("1234"), `${name} still carries the employee id`);
    assert.ok(!name.startsWith("employee-"), `${name} still starts with "employee-"`);
  }
});

test("the export date is kept in the file name", () => {
  assert.match(profileFileName(EMPLOYEE, "pdf"), DATE);
  assert.match(personalFileName(EMPLOYEE, "csv"), DATE);
  assert.match(suspensionRecordsFileName(EMPLOYEE, "pdf"), DATE);
});

test("a record with no name falls back to the employee id", () => {
  assert.match(
    personalFileName({ employee_id: 77 }, "csv"),
    /^Employee_77_Personal_Information/,
  );
  assert.match(
    personalFileName({ full_name: "Ana Rivera" }, "csv"),
    /^Ana_Rivera_Personal_Information/,
  );
});

test("characters that are illegal in a file name are stripped", () => {
  assert.match(
    personalFileName({ first_name: "Ana: Marie", last_name: "Santos/Lopez" }, "csv"),
    /^Ana_Marie_SantosLopez_Personal_Information/,
  );
});
