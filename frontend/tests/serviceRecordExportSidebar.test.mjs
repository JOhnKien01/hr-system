import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SERVICE_RECORD_TEMPLATE_NAME } from "../src/utils/exportServiceRecordXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (relative) =>
  fs.readFileSync(path.join(here, "..", "src", relative), "utf8");

test("the Service Record XLSX uses service-record-template.xlsx", () => {
  assert.equal(SERVICE_RECORD_TEMPLATE_NAME, "service-record-template.xlsx");
});

test("the profile refreshes Service Record editor details from Personal Information", () => {
  const page = src("pages/EmployeeProfile.jsx");

  assert.match(
    page,
    /placeOfBirth:\s*data\.birthplace\s*\|\|\s*""\s*,/,
    "loading the profile must seed Place of Birth from the saved record",
  );
  assert.match(
    page,
    /placeOfBirth:\s*refreshed\.birthplace\s*\|\|\s*""\s*,/,
    "saving Personal Information must refresh the editor's Place of Birth",
  );
  for (const field of ["familyName", "givenName", "middleName", "dateOfBirth"]) {
    assert.match(
      page,
      new RegExp(`${field}:\\s*(?:data|refreshed)\\.`),
      `${field} must also come from the saved record`,
    );
  }
});

test("the sidebar uses the security passcode confirmation, not the account password", () => {
  const modal = src("components/ui/ExportPreviewModal.jsx");

  assert.match(
    modal,
    /Save your edits together, then confirm once with your HRIS Security Passcode\./,
  );
  assert.match(modal, /import ServiceRecordAuthDialog/);
  assert.match(modal, /<ServiceRecordAuthDialog[\s\S]*?onVerified=/);
  assert.doesNotMatch(modal, /verifyPassword/);
  assert.doesNotMatch(modal, /enter your account password/);

  const dialog = src("components/service-records/ServiceRecordAuthDialog.jsx");
  assert.match(dialog, /useSecurityPasscode\(\)/);
  assert.match(dialog, /verifyPasscode\(value\)/);
  assert.match(dialog, /passcodeType === "pin"/);
});

test("the history preview rebuilds when service records finish loading", () => {
  const page = src("pages/EmployeeProfile.jsx");

  assert.match(
    page,
    /previewSignature\(exportTarget, serviceRecords \|\| \[\]\)/,
    "the preview key must include the loaded service records",
  );
  assert.match(page, /previewKey=\{/, "the modal must receive that key");
});

test("the PDF preview and download share the same edited details", () => {
  const page = src("pages/EmployeeProfile.jsx");
  const preview = page.match(
    /buildExportPreviewPdf[\s\S]*?exportEmployeeServiceRecordsPDF\([\s\S]*?details:\s*serviceRecordDetails,/,
  );
  assert.ok(preview, "the preview must pass the edited details");

  const download = page.match(
    /handleExportServicePDF[\s\S]*?exportEmployeeServiceRecordsPDF\([\s\S]*?details:\s*serviceRecordDetails,/,
  );
  assert.ok(download, "the download must pass the same edited details");
});
