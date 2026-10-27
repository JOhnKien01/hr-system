import test from "node:test";
import assert from "node:assert/strict";

import { buildHistoryLogColumns } from "../src/utils/historyLogColumns.js";
import { buildRecordListRows } from "../src/utils/recordListExport.js";

const SEVERITY_LABELS = {
  info: "Informational",
  success: "Successful",
  warning: "Warning",
  error: "Error",
};

const columns = buildHistoryLogColumns({
  formatTimestamp: () => "October 17, 2026 · 04:56 AM",
  formatMethod: (method, action) =>
    action?.includes("restored") ? "Restored" : method,
  severityLabels: SEVERITY_LABELS,
});

test("the history export carries the list's columns and values", () => {
  assert.deepEqual(
    columns.map((column) => column.label),
    [
      "No.",
      "Date/Time",
      "Action",
      "Description",
      "Employee",
      "Performed By",
      "Status",
    ],
  );

  const [row] = buildRecordListRows(columns, [
    {
      timestamp: "2026-10-17T08:56:00.000Z",
      actor: "juan@example.com",
      method: "PUT",
      description: "Updated employee record",
      employee: "Maria Santos Reyes",
      severity: "success",
      details: { module: "Employees", recordId: 42, action: "restored" },
    },
  ]);

  assert.deepEqual(row, [
    "1",
    "October 17, 2026 · 04:56 AM",
    "Restored",
    "Updated employee record",
    "Maria Santos Reyes",
    "juan@example.com",
    "Successful",
  ]);
});

test("a sparse history row prints dashes, never blanks", () => {
  const [row] = buildRecordListRows(columns, [{}]);

  assert.deepEqual(row, [
    "1",
    "October 17, 2026 · 04:56 AM",
    "—",
    "—",
    "—",
    "—",
    "—",
  ]);
});
