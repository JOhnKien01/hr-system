import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const profile = read("../src/pages/ContractServiceProfile.jsx");
const profileStyles = read("../src/styles/pages/ContractServiceProfile.css");
const contractApi = read("../src/api/contractApi.js");

const historyMarkup =
  profile.match(/activeTab === "history"[\s\S]*?<\/InfoCard>/)?.[0] ?? "";

// Returns the declaration block of the first rule with this exact selector.
const styleRule = (selector) => {
  const pattern = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
  );
  return profileStyles.match(pattern)?.[1] ?? "";
};

// The contract-history CSS block, from its banner comment up to SAVE CONTAINER.
const historyStyles = profileStyles.slice(
  profileStyles.indexOf("CONTRACT HISTORY — panel, table and status badges"),
  profileStyles.indexOf("SAVE CONTAINER"),
);

test("contract history renders its own table panel instead of the shared service table", () => {
  assert.ok(historyMarkup, "contract history card markup exists");
  assert.match(historyMarkup, /className="contract-history-card"/);
  assert.match(historyMarkup, /className="contract-history-title"/);
  assert.match(historyMarkup, /<History size=\{15\}/);
  assert.match(historyMarkup, /className="contract-history-wrapper"/);
  assert.match(historyMarkup, /className="contract-history-table"/);
  assert.doesNotMatch(
    historyMarkup,
    /service-table/,
    "the shared service table classes are gone",
  );
});

test("contract history keeps its four columns in order", () => {
  const headers = [...historyMarkup.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map(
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
  assert.match(historyMarkup, /record\.separation_cause/);
  assert.match(historyMarkup, /"Present"/);
});

test("contract history marks the current contract with a row state and a blue badge", () => {
  assert.match(historyMarkup, /Number\(record\.is_current\)/);
  assert.match(historyMarkup, /contract-history-row-current/);
  assert.match(historyMarkup, /"Current Contract"/);
  assert.match(historyMarkup, /contract-history-badge-/);
  assert.match(historyMarkup, /"renewed"/);
  assert.match(historyMarkup, /remarkTone/);
  assert.match(historyMarkup, /record\.separation_cause\?\.trim/);
});

test("contract history shows loading and error states", () => {
  assert.match(historyMarkup, /historyError/);
  assert.match(historyMarkup, /historyRecords === null/);
  assert.match(historyMarkup, /LoadStateMessage/);
});

test("contract history header uses a light-blue band with primary blue labels", () => {
  const cardHeader = styleRule(".contract-history-card .info-card-header");
  const headerCells = styleRule(".contract-history-table thead th");

  assert.match(cardHeader, /linear-gradient\(/);
  assert.match(cardHeader, /border-bottom:\s*2px solid var\(--primary-color\)/);
  assert.match(headerCells, /background:\s*var\(--primary-light\)/);
  assert.match(headerCells, /color:\s*var\(--primary-color\)/);
  assert.match(headerCells, /text-align:\s*center/);
});

test("contract history rows are white with horizontal separators only", () => {
  const bodyCells = styleRule(".contract-history-table tbody td");

  assert.match(bodyCells, /border-bottom:\s*1px solid var\(--border-color\)/);
  assert.match(bodyCells, /text-align:\s*center/);
  assert.match(bodyCells, /font-size:\s*var\(--font-size-table\)/);
  assert.match(
    styleRule(".contract-history-table"),
    /background:\s*var\(--bg-secondary\)/,
  );
  assert.doesNotMatch(
    historyStyles,
    /border-(left|right)/,
    "no vertical column borders",
  );
  assert.match(
    styleRule(".contract-history-table tbody tr:last-child td"),
    /border-bottom:\s*none/,
  );
});

test("contract history centres numbers and dates and left-aligns remarks", () => {
  assert.match(
    styleRule(".contract-history-table .contract-history-col-number"),
    /width:\s*64px/,
  );
  assert.match(
    styleRule(".contract-history-table td.contract-history-col-remarks"),
    /text-align:\s*left/,
  );
  assert.match(
    styleRule(".contract-history-index"),
    /font-weight:\s*var\(--font-weight-semibold\)/,
  );
});

test("contract history distinguishes the current contract and its status badges", () => {
  assert.match(
    styleRule(".contract-history-table tbody tr.contract-history-row-current td"),
    /color-mix\(/,
  );
  assert.match(
    styleRule(
      ".contract-history-table tbody tr.contract-history-row-current td:first-child",
    ),
    /box-shadow:\s*inset 3px 0 0 var\(--primary-color\)/,
  );
  assert.match(styleRule(".contract-history-badge-renewed"), /var\(--success-bg\)/);
  assert.match(styleRule(".contract-history-badge-current"), /var\(--primary-light\)/);
  assert.match(styleRule(".contract-history-badge-neutral"), /var\(--bg-tertiary\)/);
});

test("contract history table fills the card and adapts on small screens", () => {
  assert.match(styleRule(".contract-history-wrapper"), /overflow-x:\s*auto/);
  assert.match(styleRule(".contract-history-table"), /table-layout:\s*fixed/);
  assert.match(
    profileStyles,
    /@media \(max-width: 640px\)[\s\S]*?\.contract-history-table/,
  );
});
