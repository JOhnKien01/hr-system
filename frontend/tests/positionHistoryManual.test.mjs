import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const detail = readFileSync(
  new URL("pages/PositionHistoryDetail.jsx", root),
  "utf8"
);
const api = readFileSync(new URL("api/positionHistoryApi.js", root), "utf8");

test("holder cards drop salary and appointment type and rename designation", () => {
  assert.match(detail, /<dt>Position Title<\/dt>/);
  assert.doesNotMatch(detail, /<dt>Designation<\/dt>/);
  assert.doesNotMatch(detail, /<dt>Appointment Type<\/dt>/);
  assert.doesNotMatch(detail, /<dt>Salary<\/dt>/);
  assert.doesNotMatch(detail, /formatSalary/);
});

test("detail page offers add, edit, and delete only for manual records", () => {
  assert.match(detail, /Add Previous Position Holder/);
  assert.match(detail, /holder\.source === "manual"/);
  assert.match(detail, /onEdit=\{openEditForm\}/);
  assert.match(detail, /onDelete=\{setDeleteTarget\}/);
  assert.ok(detail.includes("onClick={() => onEdit?.(holder)}"));
  assert.ok(detail.includes("onClick={() => onDelete?.(holder)}"));
  assert.match(detail, /isManual && \([\s\S]*?<button/);
  assert.match(detail, /<ConfirmDialog/);
});

test("writes refetch the detail without a browser reload", () => {
  assert.match(detail, /showSuccess/);
  assert.match(detail, /await loadDetail\(\{ silent: true \}\)/);
  assert.match(detail, /showError/);
});

test("API exposes all three manual endpoints and passes the search filter", () => {
  assert.match(api, /manual-holders/);
  assert.match(api, /writeOptions\("POST", payload\)/);
  assert.match(api, /writeOptions\("PUT", payload\)/);
  assert.match(api, /method: "DELETE"/);
  assert.match(api, /const FILTER_KEYS = \[\s*"search",/);
});
