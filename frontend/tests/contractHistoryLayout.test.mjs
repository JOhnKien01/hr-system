import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const profile = read("../src/pages/ContractServiceProfile.jsx");
const profileStyles = read("../src/styles/pages/ContractServiceProfile.css");
const serviceTableStyles = read("../src/styles/components/ServiceRecordTable.css");
const contractApi = read("../src/api/contractApi.js");
const employeeController = read("../../backend/controllers/employeeController.js");

const historyMarkup =
  profile.match(/activeTab === "history"[\s\S]*?<\/InfoCard>/)?.[0] ?? "";

// Returns the declaration block of the first rule with this exact selector.
const styleRule = (selector) => {
  const pattern = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
  );
  return profileStyles.match(pattern)?.[1] ?? "";
};

test("contract history renders its titled panel with the shared service table", () => {
  assert.ok(historyMarkup, "contract history card markup exists");
  assert.match(historyMarkup, /className="contract-history-card"/);
  assert.match(historyMarkup, /className="contract-history-title"/);
  assert.match(historyMarkup, /<History size=\{15\}/);
  assert.match(historyMarkup, /<History size=\{15\}[^>]*\/>\s*Contract Records/);
  assert.match(profile, /\{ key: "history", label: "Contract Records", icon: History \}/);
  assert.match(historyMarkup, /className="service-table-wrapper contract-history-wrapper"/);
  assert.match(historyMarkup, /className="service-table contract-history-table"/);
});

test("contract history keeps its four data columns in order", () => {
  const headers = [...historyMarkup.matchAll(/data-history-column>([\s\S]*?)<\/th>/g)].map(
    (match) => match[1].replace(/\s+/g, " ").trim(),
  );

  assert.deepEqual(headers, [
    "No.",
    "Date Hired",
    "Date of Separation / End of Contract",
    "Reason / Remarks",
  ]);
});

test("contract history renders EVERY service record in the order the API returns them", () => {
  assert.match(contractApi, /\/service-records/);
  assert.match(profile, /getContractServiceRecords\(/);
  assert.match(historyMarkup, /historyRecords\.map\(/);
  assert.doesNotMatch(
    historyMarkup,
    /\.sort\(|\.reverse\(/,
    "records stay chronological",
  );
  assert.match(historyMarkup, /record\.record_id/);
  assert.match(historyMarkup, /displayContractDate\(record\.date_from\)/);
  assert.match(historyMarkup, /displayContractDate\(record\.date_to\)/);
  assert.match(historyMarkup, /record\.remark/);
  assert.match(historyMarkup, /"Present"/);
});

test("contract history marks the current contract with a row state and a blue badge", () => {
  assert.match(historyMarkup, /Number\(record\.is_current\)/);
  assert.match(historyMarkup, /contract-history-row-current/);
  assert.match(historyMarkup, /"Current Contract"/);
  assert.match(historyMarkup, /contract-history-badge-/);
  assert.match(historyMarkup, /"renewed"/);
  assert.match(historyMarkup, /remarkTone/);
  assert.match(historyMarkup, /record\.remark/);
});

test("contract history renders backend-owned original and renewal remarks", () => {
  assert.match(historyMarkup, /record\.remark/);
  assert.match(employeeController, /'Original Contract'/);
  assert.match(employeeController, /'Current Contract'/);
  assert.match(employeeController, /'Renewed'/);
  assert.match(profile, /"original"/);
  assert.match(profileStyles, /\.contract-history-badge-original/);
});

test("contract history shows loading and error states", () => {
  assert.match(historyMarkup, /historyError/);
  assert.match(historyMarkup, /historyRecords === null/);
  assert.match(historyMarkup, /LoadStateMessage/);
});

test("contract history reuses the Plantilla service-table layout and styling", () => {
  assert.match(historyMarkup, /className="service-table-wrapper contract-history-wrapper"/);
  assert.match(historyMarkup, /className="service-table contract-history-table"/);
  assert.match(historyMarkup, /className="service-col-select"/);
  assert.match(serviceTableStyles, /\.service-table\s*\{/);
  assert.match(serviceTableStyles, /\.service-table th,\s*\.service-table td\s*\{/);
  assert.match(serviceTableStyles, /\.service-table thead tr:nth-child\(2\) th\s*\{[\s\S]*?background:\s*linear-gradient\(/);
  assert.match(serviceTableStyles, /\.service-table thead tr:first-child th\s*\{[\s\S]*?border-top:\s*2px solid var\(--primary-color\)/);
  assert.match(serviceTableStyles, /\.service-table tbody tr:hover\s*\{[\s\S]*?background:\s*var\(--hover-bg\)/);
});

test("contract history supports Plantilla-style row selection and bulk deletion", () => {
  assert.match(historyMarkup, /className="service-select-cell"/);
  assert.match(historyMarkup, /className="service-row-checkbox"/);
  assert.match(historyMarkup, /className="service-row-number"/);
  assert.match(historyMarkup, /selectedHistoryIds\.includes\(record\.record_id\)/);
  assert.match(historyMarkup, /toggleHistorySelection\(record\.record_id\)/);
  assert.match(historyMarkup, /toggleAllHistoryRecords/);
  assert.match(profile, /<ArchiveConfirmDialog/);
  assert.match(contractApi, /export async function deleteContractServiceRecord/);
  assert.match(profileStyles, /\.contract-history-row-selected td:nth-child\(2\)\s*\{[^}]*box-shadow:\s*inset 3px 0 0 var\(--primary-color\)/);
});

test("contract history column widths and current row are scoped layout adaptations", () => {
  assert.match(styleRule(".contract-history-table .contract-history-col-number"), /width:\s*55px/);
  assert.match(styleRule(".contract-history-table tbody tr.contract-history-row-current td"), /background:\s*color-mix\(/);
  assert.match(styleRule(".contract-history-table tbody tr.contract-history-row-current td:nth-child(2)"), /box-shadow:\s*inset 3px 0 0 var\(--primary-color\)/);
  assert.doesNotMatch(profileStyles, /\.contract-history-table (?:thead th|tbody td)\s*\{/);
});

test("contract history distinguishes the current contract and its status badges", () => {
  assert.match(
    styleRule(".contract-history-table tbody tr.contract-history-row-current td"),
    /color-mix\(/,
  );
  assert.match(
    styleRule(
      ".contract-history-table tbody tr.contract-history-row-current td:nth-child(2)",
    ),
    /box-shadow:\s*inset 3px 0 0 var\(--primary-color\)/,
  );
  assert.match(styleRule(".contract-history-badge-renewed"), /var\(--success-bg\)/);
  assert.match(styleRule(".contract-history-badge-current"), /var\(--primary-light\)/);
  assert.match(styleRule(".contract-history-badge-original"), /var\(--bg-tertiary\)/);
  assert.match(styleRule(".contract-history-badge-neutral"), /var\(--bg-tertiary\)/);
});

test("contract history table fills the card and adapts on small screens", () => {
  assert.match(styleRule(".contract-history-wrapper"), /overflow-x:\s*auto/);
  assert.match(styleRule(".contract-history-wrapper"), /overflow-y:\s*auto/);
  assert.match(
    profileStyles,
    /@media \(max-width: 640px\)[\s\S]*?\.contract-history-table/,
  );
});
