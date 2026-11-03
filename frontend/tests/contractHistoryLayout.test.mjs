import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const profilePath = fileURLToPath(
  new URL("../src/pages/ContractServiceProfile.jsx", import.meta.url),
);
const profile = readFileSync(profilePath, "utf8");
const profileStylesPath = fileURLToPath(
  new URL("../src/styles/pages/ContractServiceProfile.css", import.meta.url),
);
const profileStyles = readFileSync(profileStylesPath, "utf8");
const contractApiPath = fileURLToPath(
  new URL("../src/api/contractApi.js", import.meta.url),
);
const contractApi = readFileSync(contractApiPath, "utf8");

test("contract history reuses the employee service record table layout", () => {
  const historyMarkup = profile.match(
    /activeTab === "history"[\s\S]*?<\/InfoCard>/,
  )?.[0];

  assert.ok(historyMarkup, "contract history card markup exists");
  assert.match(profile, /styles\/components\/ServiceRecordTable\.css/);
  assert.match(historyMarkup, /className="service-table-wrapper contract-history-table-wrapper"/);
  assert.match(historyMarkup, /className="service-table contract-history-table"/);
  assert.match(
    historyMarkup,
    /<th scope="col" className="contract-history-number-column">\s*No\.\s*<\/th>/,
  );
  assert.match(
    historyMarkup,
    /className="service-select-cell contract-history-number-column"/,
  );
  assert.match(historyMarkup, /Date Hired/);
  assert.match(historyMarkup, /Date of Separation \/ End of Contract/);
  assert.match(historyMarkup, /Reason \/ Remarks/);
});

test("contract history renders EVERY service record, not just the latest", () => {
  const historyMarkup = profile.match(
    /activeTab === "history"[\s\S]*?<\/InfoCard>/,
  )?.[0];

  assert.ok(historyMarkup, "contract history card markup exists");
  // Rows come from the service-records endpoint and are mapped, not hardcoded.
  assert.match(contractApi, /\/service-records/);
  assert.match(profile, /getContractServiceRecords\(/);
  assert.match(historyMarkup, /historyRecords\.map\(/);
  assert.match(historyMarkup, /record\.record_id/);
  assert.match(historyMarkup, /displayContractDate\(record\.date_from\)/);
  assert.match(historyMarkup, /displayContractDate\(record\.date_to\)/);
  assert.match(historyMarkup, /record\.separation_cause/);
});

test("contract history shows loading and error states", () => {
  const historyMarkup = profile.match(
    /activeTab === "history"[\s\S]*?<\/InfoCard>/,
  )?.[0];

  assert.ok(historyMarkup, "contract history card markup exists");
  assert.match(historyMarkup, /historyError/);
  assert.match(historyMarkup, /historyRecords === null/);
  assert.match(historyMarkup, /LoadStateMessage/);
});

test("contract history table text is slightly larger than the shared table default", () => {
  const bodyTextStyle = profileStyles.match(
    /\.service-table\.contract-history-table td\s*\{([^}]+)\}/,
  );
  const headerTextStyle = profileStyles.match(
    /\.service-table\.contract-history-table thead th\s*\{([^}]+)\}/,
  );

  assert.ok(bodyTextStyle, "contract history body text override exists");
  assert.match(bodyTextStyle[1], /font-size:\s*13px/);
  assert.ok(headerTextStyle, "contract history header text override exists");
  assert.match(headerTextStyle[1], /font-size:\s*13\.5px/);
});

test("contract history number column has enough width for its number", () => {
  const numberColumnStyle = profileStyles.match(
    /\.service-table\.contract-history-table \.contract-history-number-column\s*\{([^}]+)\}/,
  );

  assert.ok(numberColumnStyle, "contract history number column style exists");
  assert.match(numberColumnStyle[1], /width:\s*72px/);
});
