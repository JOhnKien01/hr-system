import test from "node:test";
import assert from "node:assert/strict";

import {
  auditDayKey,
  employeeSummary,
  employeeSummaryTitle,
  filterCertificates,
  filterExportLogs,
  formatAuditTimestamp,
  formatFileSize,
  paginate,
  sortNewestFirst,
} from "../src/utils/auditHistory.js";

const CERTIFICATES = [
  {
    certificate_id: 1,
    certificate_type: "Certificate of Employment",
    reference_number: "COE-20261026-AAAAAA",
    generated_by: "maria@example.com",
    generated_at: "2026-10-26T01:00:00.000Z", // Oct 26, 09:00 in Manila
    employee_name: "Dela Cruz Juan Santos",
    file_name: "COE-Dela_Cruz_Juan_Santos.pdf",
  },
  {
    certificate_id: 2,
    certificate_type: "Certificate of Service",
    reference_number: "COS-20261027-BBBBBB",
    generated_by: "peter@example.com",
    generated_at: "2026-10-27T02:30:00.000Z", // Oct 27, 10:30 in Manila
    employee_name: "Dela Cruz Juan Santos",
    file_name: "COS-Dela_Cruz_Juan_Santos.pdf",
  },
];

const EXPORT_LOGS = [
  {
    export_log_id: 10,
    export_type: "Employee List — Full Employee Data",
    export_format: "PDF",
    exported_by: "maria@example.com",
    exported_at: "2026-10-26T01:00:00.000Z",
    status: "success",
    employee_count: 2,
    data_included: ["Personal Information", "Service Records"],
    file_name: "employees-full-details-2026-10-26.pdf",
    employees: [
      { employee_name: "Dela Cruz Juan Santos", plantilla_item_no: "ITEM-1" },
      { employee_name: "Reyes Ana", plantilla_item_no: "ITEM-2" },
    ],
  },
  {
    export_log_id: 11,
    export_type: "Individual Employee Data — Service Record",
    export_format: "XLSX",
    exported_by: "peter@example.com",
    exported_at: "2026-10-27T02:30:00.000Z",
    status: "success",
    employee_count: 1,
    data_included: ["Service Records"],
    file_name: "Dela_Cruz_Service_Record.xlsx",
    employees: [{ employee_name: "Dela Cruz Juan Santos", plantilla_item_no: "ITEM-1" }],
  },
];

test("audit timestamps render in Philippine time and never invent a date", () => {
  const formatted = formatAuditTimestamp("2026-10-26T01:00:00.000Z");
  assert.match(formatted, /Oct 26, 2026/);
  assert.match(formatted, /09:00/);

  assert.equal(formatAuditTimestamp(null), "Date unavailable");
  assert.equal(formatAuditTimestamp("not-a-date"), "Date unavailable");
});

test("the date-range day key follows the Manila calendar", () => {
  // 16:30 UTC is already the next calendar day in Manila (UTC+8).
  assert.equal(auditDayKey("2026-10-26T16:30:00.000Z"), "2026-10-27");
});

test("certificate search matches type, reference, actor, name and filename", () => {
  assert.equal(filterCertificates(CERTIFICATES, { search: "COS-2026" }).length, 1);
  assert.equal(
    filterCertificates(CERTIFICATES, { search: "peter@example" })[0].certificate_id,
    2,
  );
  assert.equal(
    filterCertificates(CERTIFICATES, { search: "Dela_Cruz" }).length,
    2,
  );
});

test("certificate filters combine actor, search and inclusive date range", () => {
  assert.deepEqual(
    filterCertificates(CERTIFICATES, {
      from: "2026-10-27",
      to: "2026-10-27",
    }).map((row) => row.certificate_id),
    [2],
  );

  assert.deepEqual(
    filterCertificates(CERTIFICATES, { search: "employment" }).map((row) => row.certificate_id),
    [1],
  );

  assert.equal(
    filterCertificates(CERTIFICATES, { generatedBy: "nobody@example.com" }).length,
    0,
  );
});

test("export log filters cover date, actor and employee names", () => {
  assert.deepEqual(
    filterExportLogs(EXPORT_LOGS, { date: "2026-10-27" }).map(
      (row) => row.export_log_id,
    ),
    [11],
  );

  assert.deepEqual(
    filterExportLogs(EXPORT_LOGS, { search: "Reyes Ana" }).map(
      (row) => row.export_log_id,
    ),
    [10],
  );

  assert.deepEqual(
    filterExportLogs(EXPORT_LOGS, { search: ".xlsx" }).map(
      (row) => row.export_log_id,
    ),
    [11],
  );

  assert.equal(
    filterExportLogs(EXPORT_LOGS, { exportedBy: "peter@example.com" }).length,
    1,
  );
});

test("pagination clamps the page and reports the visible range", () => {
  const page = paginate([1, 2, 3, 4, 5], 3, 2);
  assert.deepEqual(page.items, [5]);
  assert.equal(page.currentPage, 3);
  assert.equal(page.totalPages, 3);
  assert.equal(page.firstResult, 5);
  assert.equal(page.lastResult, 5);

  const empty = paginate([], 2, 8);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.firstResult, 0);
});

test("newest-first sorting tolerates unknown timestamps", () => {
  const sorted = sortNewestFirst(
    [
      { id: 1, at: "2026-10-26T01:00:00.000Z" },
      { id: 2, at: null },
      { id: 3, at: "2026-10-27T01:00:00.000Z" },
    ],
    (row) => row.at,
  );
  assert.deepEqual(sorted.map((row) => row.id), [3, 1, 2]);
});

test("employee summaries name a few records and count the rest", () => {
  assert.equal(
    employeeSummary([
      { employee_name: "Dela Cruz Juan" },
      { employee_name: "Reyes Ana" },
    ]),
    "Dela Cruz Juan, Reyes Ana",
  );

  assert.equal(
    employeeSummary([
      { employee_name: "A" },
      { employee_name: "B" },
      { employee_name: "C" },
      { employee_name: "D" },
    ]),
    "A, B and 2 more",
  );

  assert.match(employeeSummaryTitle(EXPORT_LOGS[0].employees), /ITEM-1/);
  assert.equal(employeeSummary([]), "—");
});

test("file sizes are human readable and never guess for missing values", () => {
  assert.equal(formatFileSize(0), "—");
  assert.equal(formatFileSize(900), "900 B");
  assert.equal(formatFileSize(2048), "2.0 KB");
  assert.equal(formatFileSize(3 * 1024 * 1024), "3.0 MB");
});
