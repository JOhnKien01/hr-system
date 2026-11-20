import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const table = readFileSync(new URL("components/LeaveLedgerTable.jsx", root), "utf8");
const tab = readFileSync(new URL("components/LeaveRecordsTab.jsx", root), "utf8");
const css = readFileSync(
  new URL("styles/components/LeaveRecords.css", root),
  "utf8"
);

test("leave rows edit inline with a single editing id and no drawer", () => {
  assert.match(table, /useState\(null\)[\s\S]*editingId/);
  assert.doesNotMatch(table, /LeaveEditDrawer/);
  assert.match(table, /service-record-editing/);
  assert.match(table, /service-action-save/);
  assert.match(table, /service-action-cancel/);
  assert.match(table, /type="number"/);
  assert.doesNotMatch(table, /<DatePicker/);
  assert.match(table, /Reason for this change/);
});

test("grouped VL+SL rows choose one line and send its ledger id", () => {
  assert.match(table, /editLineType/);
  assert.match(table, /changeLine\(record, event\.target\.value\)/);
  assert.match(table, /ledgerId: lineId\(record, lineType\)/);
});

test("invalid drafts stay in edit mode and errors do not close the row", () => {
  assert.match(table, /validateDraft\(draft\)/);
  assert.match(table, /if \(Object\.keys\(nextErrors\)\.length > 0\) return/);
  const catchBlock = table.slice(
    table.indexOf("catch (err)"),
    table.indexOf("finally")
  );
  assert.match(catchBlock, /showError/);
  assert.doesNotMatch(catchBlock, /cancelEdit/);
});

test("the grouped header keeps five groups and their subcolumns", () => {
  assert.match(table, /<th rowSpan=\{2\}>Period<\/th>/);
  assert.match(
    table,
    /<th colSpan=\{5\} className="leave-colgroup">Particulars<\/th>/
  );
  assert.match(
    table,
    /<th colSpan=\{4\} className="leave-colgroup leave-colgroup--vl">Vacation Leave \(VL\)<\/th>/
  );
  assert.match(
    table,
    /<th colSpan=\{4\} className="leave-colgroup leave-colgroup--sl">Sick Leave \(SL\)<\/th>/
  );
  // Date & Action is one column whose sub-header stacks both labels.
  assert.match(
    table,
    /<th className="leave-colgroup leave-colgroup--da">Date &amp; Action<\/th>/
  );
  assert.match(table, /<span>Taken on<\/span>\s*<span>Application for Leave<\/span>/);
  // Nine literal sub-headers plus the five rendered from PARTICULARS_FIELDS.
  assert.equal((table.match(/className="leave-sub/g) || []).length, 10);
  assert.match(
    table,
    /\{PARTICULARS_FIELDS\.map\(\(\{ key, label \}\) => \(\s*<th key=\{key\} className="leave-sub leave-particulars-head">\{label\}<\/th>/
  );
  // The date is a plain text input, not the calendar picker.
  assert.match(table, /aria-label="Taken on"[\s\S]*?type="text"/);
  assert.doesNotMatch(table, /date-picker/);
  // The sub-header row uses the same band as the group headers.
  assert.match(css, /thead tr:nth-child\(2\) th\.leave-sub \{\s*background: #e7f0fb;/);
  assert.doesNotMatch(css, /#f4f8fd/);
  // Every cell has a black grid line.
  assert.match(css, /border: 1px solid #000;/);
  assert.doesNotMatch(css, /#cddff2/);
});

test("every header and body cell has one continuous 1px black grid line", () => {
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*border: 1px solid #000;/);
  const grid = css.slice(css.indexOf("TABLE GRID"), css.indexOf("COLUMN WIDTHS"));
  assert.match(grid, /thead th,/);
  assert.match(grid, /tbody td \{\s*border: 1px solid #000;/);
  // The old light table dividers are gone (the 2px panel band is not a cell).
  assert.doesNotMatch(css, /#dbe6f4/);
  assert.doesNotMatch(css, /#eef2f7/);
});

test("the ledger fits its container without horizontal scrolling", () => {
  const wrapper = css.slice(
    css.indexOf(".leave-ledger-wrapper.service-table-wrapper"),
    css.indexOf("}", css.indexOf(".leave-ledger-wrapper.service-table-wrapper"))
  );
  assert.match(wrapper, /overflow: visible/);
  assert.match(wrapper, /max-width: 100%/);
  assert.match(wrapper, /border: none/);
  // A rounded/clipping card would cut the table's square black outline.
  assert.match(wrapper, /border-radius: 0/);
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*width: 100%;/);
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*max-width: 100%;/);
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*min-width: 0;/);
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*table-layout: fixed;/);
  assert.match(css, /\.leave-ledger\.service-table \{[^}]*border-collapse: collapse;/);
  assert.doesNotMatch(css, /min-width: 1320px/);
  assert.match(css, /\.leave-ledger th,\s*\.leave-ledger td \{ box-sizing: border-box; \}/);

  assert.match(css, /\.leave-col-period \{ width: 6%; \}/);
  for (const col of ["vlfl", "sl", "spl", "wl", "others"]) {
    assert.match(css, new RegExp(`\\.leave-col-part-${col} \\{ width: 4\\.5%; \\}`));
  }
  assert.match(css, /\.leave-col-date-action \{ width: 8\.5%; \}/);
  assert.match(css, /\.leave-col-actions \{ width: 7%; \}/);
  // Corresponding VL and SL columns stay equally wide.
  for (const col of ["earned", "abs-w-pay", "balance", "abs-w-o-pay"]) {
    assert.match(css, new RegExp(`\\.leave-col-vl-${col} \\{ width: 7%; \\}`));
    assert.match(css, new RegExp(`\\.leave-col-sl-${col} \\{ width: 7%; \\}`));
  }
  // The columns add up to the full width, so the table never overflows.
  const widths = [...css.matchAll(/\.leave-col-[\w-]+ \{ width: ([\d.]+)%; \}/g)]
    .map((match) => Number(match[1]));
  assert.equal(widths.length, 16);
  assert.equal(widths.reduce((total, value) => total + value, 0), 100);
});

test("both balance columns are highlighted blue with black bold values", () => {
  assert.match(
    css,
    /tbody td\.leave-balance--vl \{\s*background: #e8f1fe;\s*color: #000;\s*font-weight: 700;/
  );
  assert.match(
    css,
    /tbody td\.leave-balance--sl \{\s*background: #e8f1fe;\s*color: #000;\s*font-weight: 700;/
  );
  // The old green SL tint is gone from the balance column.
  assert.doesNotMatch(css, /#e6f7ec/);
  assert.doesNotMatch(css, /#166534/);
  assert.match(table, /leave-num leave-balance leave-balance--vl/);
  assert.match(table, /leave-num leave-balance leave-balance--sl/);
  // Values keep the existing three-decimal format.
  assert.match(table, /Number\(record\.vlBalance \|\| 0\)\.toFixed\(3\)/);
  assert.match(table, /Number\(record\.slBalance \|\| 0\)\.toFixed\(3\)/);
});

test("the tab uses the same panel and header band as the other profile tabs", () => {
  assert.match(tab, /className="leave-ledger-panel"/);
  assert.match(tab, /className="leave-ledger-header"/);
  assert.match(tab, /<h3>Leave Ledger<\/h3>/);
  assert.match(tab, /leave-year-filter[\s\S]*service-record-add-button/);
  assert.match(css, /\.leave-ledger-panel \{[^}]*border-radius: 12px;/);
  assert.match(css, /\.leave-ledger-header \{[^}]*border-bottom: 2px solid var\(--primary-color\);/);
  assert.match(css, /\.leave-ledger-header h3 \{[^}]*text-transform: uppercase;/);
  // The old standalone page header must not come back.
  assert.doesNotMatch(css, /\.leave-records-header/);
});

test("dead drawer and edit-section styles are gone", () => {
  assert.doesNotMatch(css, /\.leave-drawer/);
  assert.doesNotMatch(css, /\.leave-edit-section/);
  assert.doesNotMatch(css, /\.leave-projected-balance/);
  assert.doesNotMatch(css, /\.leave-ledger-wrap\b/);
  // The standalone Add Entry form (modal) is gone too.
  assert.doesNotMatch(css, /\.leave-form-section/);
  assert.doesNotMatch(css, /\.leave-category-tab/);
  assert.doesNotMatch(css, /\.leave-entry-modal/);
  assert.doesNotMatch(tab, /LeaveEntryModal/);
  // The separate date/reference columns were merged into Date & Action.
  assert.doesNotMatch(css, /td\.leave-reference/);
});

test("Add opens a blank editable row inside the table, not a modal", () => {
  assert.match(tab, /const \[newRowRequest, setNewRowRequest\] = useState\(0\)/);
  assert.match(tab, /setNewRowRequest\(\(value\) => value \+ 1\)/);
  assert.match(tab, /newRowRequest=\{newRowRequest\}/);
  assert.match(tab, /onCreate=\{handleCreate\}/);
  assert.match(table, /className="service-record-editing leave-new-row"/);
  assert.match(table, /aria-label="Save new entry"/);
  assert.match(table, /aria-label="Cancel new entry"/);
  assert.match(table, /function emptyNewDraft/);
  assert.match(css, /\.leave-ledger \.leave-new-row td \{ background: #f0f6ff; \}/);
  // The draft row is appended after the saved records, never above them.
  assert.ok(
    table.indexOf("{newDraft && (") > table.indexOf("{records.map((record) => {")
  );
  // The appended row is scrolled into view on a long ledger.
  assert.match(table, /scrollIntoView\(\{ block: "nearest"/);
});

test("Particulars is five leave-type day columns, editable inline", () => {
  const fields = table.slice(
    table.indexOf("const PARTICULARS_FIELDS"),
    table.indexOf("];", table.indexOf("const PARTICULARS_FIELDS"))
  );
  for (const label of ["VL/FL", "SL", "SPL", "WL", "Others"]) {
    assert.match(fields, new RegExp(label.replace("/", "\\/")));
  }
  // Every saved row renders five cells, and both the edit and new rows use
  // number inputs for them.
  assert.match(
    table,
    /PARTICULARS_FIELDS\.map\(\(\{ key, label \}\) => \(\s*<td key=\{key\} className="leave-num leave-particulars-count">/
  );
  assert.match(table, /\{PARTICULARS_FIELDS\.map\(particularsCell\)\}/);
  assert.match(table, /aria-label=\{`\$\{label\} days`\}/);
  // The day counts travel with the create/edit payloads.
  assert.match(table, /PARTICULARS_FIELDS\.map\(\(\{ key \}\) => \[/);
  assert.doesNotMatch(css, /\.leave-col-particulars\b/);
});

test("the new row is one table row with no reason section", () => {
  const start = table.indexOf("function NewLedgerRow");
  const end = table.indexOf("export default function LeaveLedgerTable");
  const newRow = table.slice(start, end);
  assert.equal((newRow.match(/<tr\b/g) || []).length, 1);
  assert.doesNotMatch(newRow, /textarea/);
  assert.doesNotMatch(newRow, /Reason/);
  assert.doesNotMatch(newRow, /leave-new-row-details/);
  assert.doesNotMatch(css, /\.leave-new-row-details/);
  // Credit-only lines still satisfy the server's adjustment guard.
  assert.match(table, /reason: particulars/);
});

test("the new row posts one line per filled leave type and no balance", () => {
  assert.match(table, /function newRowLines/);
  assert.match(table, /leaveType: prefix\.toUpperCase\(\)/);
  assert.match(table, /lines: newRowLines\(newDraft\)/);
  // Balances are never part of the request payload.
  assert.doesNotMatch(table, /balance:\s*(Number|toNum|projected)/);
});

test("editing a saved row also edits its period, kept in step with the date", () => {
  assert.match(table, /period: \(values\.effectiveDate \|\| record\?\.period \|\| ""\)\.slice\(0, 7\)/);
  assert.match(table, /const updateEditPeriod = \(value\) =>/);
  assert.match(table, /const updateEditDate = \(value\) =>/);
  assert.match(table, /type="month"/);
  assert.match(table, /errors\.period/);
  // The saved payload still sends the date; the backend derives the period.
  assert.match(table, /effectiveDate: draft\.effectiveDate \|\| `\$\{draft\.period\}-01`/);
});

test("new-row balance cells are read-only and show the projection", () => {
  const start = table.indexOf("function NewLedgerRow");
  const end = table.indexOf("export default function LeaveLedgerTable");
  const newRow = table.slice(start, end);
  const balanceCells = newRow.match(/leave-balance--(?:vl|sl)"[\s\S]*?<\/td>/g) || [];
  assert.equal(balanceCells.length, 2);
  for (const cell of balanceCells) assert.doesNotMatch(cell, /<input/);
  assert.match(newRow, /projectedBalance\(summary\?\.vl/);
  assert.match(newRow, /projectedBalance\(summary\?\.sl/);
});
