import test from "node:test";
import assert from "node:assert/strict";

// The export roster must follow the server's total across pages. Stub fetch at
// the API boundary: the server caps a response at 100 rows even when the
// client asks for 200, which is the shape that produced a 100-row export.
const calls = [];
const TOTAL = 135;
const SERVER_PAGE = 100;
let lastParams = null;

globalThis.fetch = async (url) => {
  const parsed = new URL(String(url), "http://localhost");
  const offset = Number(parsed.searchParams.get("offset") || 0);
  const limit = Number(parsed.searchParams.get("limit") || 100);
  calls.push({ offset, limit });
  lastParams = parsed.searchParams;
  const size = Math.min(limit, SERVER_PAGE, Math.max(TOTAL - offset, 0));
  const data = Array.from({ length: size }, (_, index) => ({
    employee_id: `E-${offset + index + 1}`,
    full_name: `Employee ${offset + index + 1}`,
  }));
  return {
    ok: true,
    status: 200,
    json: async () => ({ total: TOTAL, limit, offset, stats: {}, data }),
  };
};

const { getAllOfficialEmployeesForExport } = await import(
  "../src/api/employeeApi.js"
);

test("the export roster loads every page until the server total is reached", async () => {
  calls.length = 0;

  const employees = await getAllOfficialEmployeesForExport();

  assert.equal(employees.length, 135, "all 135 officials reach the export");
  assert.ok(calls.length >= 2, "more than one page was requested");
  assert.deepEqual(
    calls.map((call) => call.offset),
    [0, 100],
  );
  assert.ok(
    calls.every((call) => call.limit === 200),
    "every page asks for the backend's maximum page size",
  );
  assert.equal(employees[134].employee_id, "E-135");
});

test("the roster follows the view the user is exporting", async () => {
  calls.length = 0;

  await getAllOfficialEmployeesForExport({
    q: "juan",
    filters: { operatingUnit: ["DOTr Central"] },
    sort: "last_name",
    dir: "asc",
  });

  assert.equal(lastParams.get("q"), "juan");
  assert.equal(lastParams.get("operatingUnit"), "DOTr Central");
  assert.equal(lastParams.get("sort"), "last_name");
  assert.equal(lastParams.get("dir"), "asc");
});
