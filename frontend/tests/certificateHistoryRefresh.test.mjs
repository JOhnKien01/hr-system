import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = (relativePath) =>
  readFileSync(
    fileURLToPath(new URL(relativePath, import.meta.url)),
    "utf8",
  );

const historySource = source("../src/components/CertificateHistory.jsx");
const modalSource = source("../src/components/CertificateModal.jsx");
const profileSource = source("../src/pages/EmployeeProfile.jsx");
const auditApiSource = source("../src/api/auditHistoryApi.js");
const auditCssSource = source("../src/styles/components/RecordAudit.css");

test("certificate history reloads after a saved certificate", () => {
  const savedRecordIndex = modalSource.indexOf(
    "await createCertificateRecord(employeeId, {",
  );
  const notificationIndex = modalSource.indexOf("onGenerated?.();");

  assert.ok(savedRecordIndex >= 0);
  assert.ok(
    notificationIndex > savedRecordIndex,
    "notify only after the history record saves",
  );
  assert.match(
    profileSource,
    /onGenerated=\{\(\) =>\s*setCertificateHistoryRefreshKey\(\(key\) => key \+ 1\)\s*\}/,
  );
  assert.match(
    profileSource,
    /<CertificateHistory[^>]*refreshKey=\{certificateHistoryRefreshKey\}/,
  );
  assert.match(
    historySource,
    /useEffect\(\(\) => \{\s*\/\/ eslint-disable-next-line react-hooks\/set-state-in-effect -- initial fetch for the active employee tab\s*loadCertificates\(\);\s*\}, \[loadCertificates, refreshKey\]\);/,
  );
});

test("certificate history has no date-range filtering controls", () => {
  assert.doesNotMatch(historySource, /aria-label="Certificates generated (from|until)"/);
  assert.doesNotMatch(historySource, /const \[fromDate|const \[toDate/);
  assert.match(
    historySource,
    /filterCertificates\(certificates, \{\s*search,\s*generatedBy,\s*\}\)/,
  );
});

test("certificate history search describes details and actions header stays blank", () => {
  assert.match(historySource, /placeholder="Search certificate details"/);
  assert.doesNotMatch(
    historySource,
    /<th className="record-audit-actions-head">Actions<\/th>/,
  );
});

test("delete is password-confirmed, accessible, hover-revealed, and preserves row layout", () => {
  assert.match(historySource, /className="record-audit-action-btn record-audit-delete-action"/);
  assert.match(historySource, /aria-label=\{`Delete \$\{certificate\.certificate_type\}/);
  assert.match(historySource, /title=\{`Delete \$\{certificate\.certificate_type\} history`\}/);
  assert.match(historySource, /confirmLabel="Delete Permanently"/);
  assert.match(historySource, /Enter your current password/);
  assert.match(historySource, /type=\{showDeletePassword \? "text" : "password"\}/);
  assert.match(historySource, /setCertificates\(\(previous\) =>\s*previous\.filter/);
  assert.match(auditCssSource, /tbody tr:hover \.record-audit-delete-action/);
  assert.match(auditCssSource, /tbody tr:focus-within \.record-audit-delete-action/);
  assert.match(auditCssSource, /opacity: 0;/);
  assert.match(auditCssSource, /pointer-events: none;/);
});

test("single-record deletion retains password verification while bulk clear requires typed confirmation", () => {
  assert.match(auditApiSource, /method: "DELETE"/);
  assert.match(auditApiSource, /body: JSON\.stringify\(\{ password \}\)/);
  assert.match(auditApiSource, /credentials: "include"/);
  assert.match(historySource, /await deleteCertificateRecord\(certificateToDelete\.certificate_id, deletePassword\)/);
  assert.match(historySource, /catch \(err\) \{\s*setDeleteError\(err\?\.message/);
  assert.doesNotMatch(historySource, /console\.(log|error).*deletePassword/);
});

test("Clear History is scoped to the employee and confirms by typing DELETE", () => {
  assert.match(historySource, /className="record-audit-clear-history-btn"/);
  assert.match(historySource, /deleteEmployeeCertificateHistory\(employeeId, clearHistoryConfirmation\)/);
  assert.match(historySource, /Type DELETE to confirm/);
  assert.match(historySource, /clearHistoryConfirmation\.trim\(\)\.toUpperCase\(\) !== "DELETE"/);
  assert.match(historySource, /await deleteEmployeeCertificateHistory\(employeeId, clearHistoryConfirmation\);\s*setCertificates\(\[\]\)/);
  assert.match(auditApiSource, /employees\/\$\{employeeId\}\/certificates/);
  assert.match(auditApiSource, /body: JSON\.stringify\(\{ confirmation \}\)/);
});
