import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const table = readFileSync(new URL("components/LeaveLedgerTable.jsx", root), "utf8");
const tab = readFileSync(new URL("components/LeaveRecordsTab.jsx", root), "utf8");
const cards = readFileSync(new URL("components/LeaveSummaryCards.jsx", root), "utf8");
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
  assert.doesNotMatch(table, /leave-inline-edit-details/);
  assert.doesNotMatch(table, /Leave line/);
  assert.match(table, /title="Confirm Leave Ledger Changes"/);
});

test("grouped VL+SL rows choose one line and send each line's ledger id", () => {
  assert.match(table, /editLineType/);
  // The Leave Line selector is gone: one line stays active for the whole edit.
  assert.doesNotMatch(table, /changeLine/);
  assert.match(table, /ledgerId: lineId\(savedRecord, activeType\)/);
  // Editing the other leave type's PARTICULARS count persists that line too,
  // so the saved absence matches the live preview.
  // Compared against the untouched record: the projected row already carries
  // the mapped absence, so using it would always skip the second line.
  assert.match(table, /const savedRecord = records\.find\(\(row\) => row\.id === record\.id\) \|\| record;/);
  assert.match(table, /const extraPayloads = \(savedRecord\.transactions \|\| \[\]\)/);
  assert.match(table, /ledgerId: line\.leaveLedgerId/);
  assert.match(tab, /Array\.isArray\(payload\) \? payload : \[payload\]/);
});

test("invalid drafts stay in edit mode and errors do not close the row", () => {
  assert.match(table, /derivedAbsence\(activeType\)/);
  // Empty amounts are zero, not errors; only a filled-in invalid value is
  // reported (the shared rule also accepts integers and decimals).
  assert.match(table, /amountError\(draft\[field\], label\)/);
  assert.match(table, /amountError\(draft\[key\], `\$\{label\} days`\)/);
  assert.doesNotMatch(table, /value === "" \|\| !Number\.isFinite/);
  assert.match(table, /validateDraft\(draft\)/);
  assert.match(table, /if \(Object\.keys\(nextErrors\)\.length > 0\) return/);
  const catchBlock = table.slice(
    table.indexOf("catch (err)"),
    table.indexOf("finally")
  );
  assert.match(catchBlock, /showError/);
  assert.doesNotMatch(catchBlock, /cancelEdit/);
});

test("saving an edited row asks for a reason in a separate confirmation card", () => {
  assert.match(table, /const openSaveConfirm = \(record\) =>/);
  assert.match(table, /onClick=\{\(\) => openSaveConfirm\(record\)\}/);
  assert.match(table, /const confirmSave = async \(\) =>/);
  assert.match(table, /const cancelSaveConfirm = \(\) =>/);
  assert.match(table, /title="Confirm Leave Ledger Changes"/);
  assert.match(
    table,
    /message="Please provide a reason for making changes to this leave ledger entry\."/
  );
  assert.match(table, /confirmLabel="Confirm Save"/);
  assert.match(table, /onCancel=\{cancelSaveConfirm\}/);
  assert.match(table, /placeholder="Enter reason for this change\.\.\."/);
  assert.match(table, /Minimum 5 characters\./);

  // Trimmed reason is required and travels with the payload captured on Save.
  assert.match(table, /const reason = saveReason\.trim\(\);/);
  assert.match(table, /if \(reason\.length < 5\)/);
  assert.match(table, /payloads\.map\(\(payload\) => \(\{ \.\.\.payload, reason \}\)\)/);
  assert.match(table, /setSaveConfirm\(\{/);
  assert.match(table, /if \(saving \|\| !saveConfirm\) return;/);
  assert.match(table, /busy=\{saving\}/);
  assert.doesNotMatch(table, /draft\.reason/);
  // Cancelling the card only closes it; cancelEdit stays on the row's X.
  assert.match(table, /onClick=\{cancelEdit\}/);
  assert.doesNotMatch(css, /leave-inline-edit-details|leave-inline-details|leave-inline-field|leave-inline-note/);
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
  assert.match(table, /Application for Leave \/ Remarks/);
  // Date & Action holds a manually typed date plus the remarks field; the date
  // is never pre-filled with today's date and is typed into a plain text box.
  assert.doesNotMatch(table, /aria-label="Taken on"/);
  assert.match(table, /placeholder="YYYY-MM-DD"/);
  assert.match(table, /aria-label="Date & Action date"/);
  assert.match(table, /placeholder="Enter leave application remarks\.\.\."/);
  // Nine literal sub-headers plus the five rendered from PARTICULARS_FIELDS.
  assert.equal((table.match(/className="leave-sub/g) || []).length, 10);
  assert.match(
    table,
    /\{PARTICULARS_FIELDS\.map\(\(\{ key, label \}\) => \(\s*<th key=\{key\} className="leave-sub leave-particulars-head">\{label\}<\/th>/
  );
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
    table.indexOf("{newDraft && (") > table.indexOf("{displayRecords.map((record) => {")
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
    /PARTICULARS_FIELDS\.map\(\(\{ key, label, text \}\) => \(\s*<td key=\{key\} className="leave-num leave-particulars-count">/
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
  assert.match(table, /const lines = newRowLines\(newDraft\)/);
  assert.match(table, /lines,/);
  // Balances are never part of the request payload.
  assert.doesNotMatch(table, /balance:\s*(Number|toNum|projected)/);
});

test("editing a saved row also edits its period, kept in step with the date", () => {
  assert.match(table, /period: \(values\.effectiveDate \|\| record\?\.period \|\| ""\)\.slice\(0, 7\)/);
  assert.match(table, /const updateEditPeriod = \(value\) =>/);
  // The date is typed in its own input and the period is chosen separately;
  // picking a month never rewrites the date.
  assert.doesNotMatch(table, /updateEditDate/);
  assert.match(table, /value=\{draft\.effectiveDate\}/);
  // The period is picked and shown as a month word, never "YYYY-MM".
  assert.doesNotMatch(table, /type="month"/);
  assert.match(table, /MONTH_NAMES\.map\(\(name, index\)/);
  assert.match(table, /formatMonthName\(record\.effectiveDate \|\| record\.period\)/);
  assert.match(table, /errors\.period/);
  // A blank date is saved as blank; the period dropdown supplies the month.
  assert.match(table, /effectiveDate: typedDate\(draft\.effectiveDate\)/);
  assert.match(table, /period: draft\.period/);
});

test("the Date & Action cell is a plain typed box, not a date picker", () => {
  // No native picker anywhere in the ledger table...
  assert.doesNotMatch(table, /type="date"/);
  assert.match(table, /placeholder="YYYY-MM-DD"/);
  assert.match(table, /maxLength=\{10\}/);
  // ...the typed text is normally validated and normalized to the stored form...
  assert.match(table, /function typedDate/);
  assert.match(table, /date\.getUTCDate\(\) !== day/);
  assert.match(table, /effectiveDate: typedDate\(draft\.effectiveDate\)/);
  assert.match(table, /effectiveDate: typedDate\(newDraft\.dateTaken\)/);
  assert.match(table, /errors\.effectiveDate = "Enter a valid date \(YYYY-MM-DD\)\."/);
  assert.match(table, /errors\.dateTaken = "Enter a valid date \(YYYY-MM-DD\)\."/);
  // ...and a blank box still saves nothing rather than today's date.
  assert.match(table, /if \(!text\) return null;/);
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

test("the summary cards follow the live projection", () => {
  assert.match(table, /onBalancesChange\?\.\(\{ vl: liveVl, sl: liveSl \}\)/);
  assert.match(tab, /onBalancesChange=\{handleBalancesChange\}/);
  assert.match(tab, /vlBalance=\{liveBalances \? liveBalances\.vl : summary\.vl\}/);
  assert.match(tab, /slBalance=\{liveBalances \? liveBalances\.sl : summary\.sl\}/);
  // The cards print the projected value, so the same formula is visible there.
  assert.match(cards, /\{days\(vlBalance\)\}/);
  assert.match(cards, /\{days\(slBalance\)\}/);
  assert.doesNotMatch(cards, /Math\.max\(0/);
  // The new-row projection is the same previous + earned - absence rule.
  const newRow = table.slice(
    table.indexOf("function projectedBalance"),
    table.indexOf("function NewLedgerRow")
  );
  assert.match(newRow, /return Number\(\(base \+ credits - used\)\.toFixed\(3\)\)/);
});

test("new entries default to 1.25 earned and never invent a date or a zero", () => {
  const start = table.indexOf("function emptyNewDraft");
  const draft = table.slice(start, table.indexOf("\n}", start));
  assert.match(table, /const DEFAULT_EARNED = "1\.25"/);
  assert.match(draft, /vlEarned: DEFAULT_EARNED/);
  assert.match(draft, /slEarned: DEFAULT_EARNED/);
  // Blank stays blank: no date and no 0.000 are typed in for the user.
  assert.match(draft, /dateTaken: ""/);
  assert.match(draft, /vlAbsWithoutPay: ""/);
  assert.match(draft, /slAbsWithoutPay: ""/);
  assert.doesNotMatch(table, /dateTaken: `\$\{month\}-01`/);
  assert.doesNotMatch(draft, /new Date\(\)/);
});

test("ABS UND W/O PAY is free text and stays out of the balance math", () => {
  assert.match(table, /type="text"[\s\S]*leave-inline-input--text/);
  assert.match(table, /maxLength=\{MAX_FREE_TEXT\}/);
  assert.doesNotMatch(table, /draftNumber\(draft, `\$\{prefix\}AbsWithoutPay`\)/);
  // A remark still makes the line a deduction and travels as text.
  assert.match(table, /absenceWithPay > 0 \|\| absenceWithoutPay !== null/);
  assert.match(table, /absenceWithoutPay: remarksText\(draft\.absenceWithoutPay\)/);
  // The numeric balance formula only ever reads earned minus absence with pay.
  assert.doesNotMatch(table, /projectedBalance\([^)]*AbsWithoutPay/);
});

test("the Others PARTICULARS cell accepts text as well as numbers", () => {
  assert.match(table, /\{ key: "othersDays", label: "Others", text: true \}/);
  // Its input is a text box in both the new and the edited row...
  assert.match(table, /placeholder="e\.g\. N\/A"/);
  assert.match(table, /leave-inline-input--text/);
  // ...it is shown exactly as stored...
  assert.match(table, /text \? \(\s*String\(record\[key\]\)/);
  // ...it skips numeric validation...
  assert.match(table, /if \(text\) continue;/);
  // ...and it travels in the payload as text, never as an amount.
  assert.match(table, /text\s*\? remarksText\(draft\[key\]\)/);
  assert.match(table, /text\s*\? remarksText\(newDraft\[key\]\)/);
});

test("the period picker lists month and year from the loaded years", () => {
  assert.match(table, /function periodYears\(value, years\)/);
  assert.match(table, /\{`\$\{name\} \$\{year\}`\}/);
  assert.match(table, /\{periodYears\(value, years\)\.map\(\(year\) => \(/);
  assert.match(tab, /periodYears=\{years\}/);
  // The year is generated, never hardcoded.
  assert.doesNotMatch(table, /2026/);
});

test("a deduction above the available credits is rejected before saving", () => {
  assert.match(
    table,
    /Insufficient \$\{label\} balance\. Available credits: \$\{available\.toFixed\(3\)\} days\./
  );
  assert.match(table, /Insufficient Vacation Leave balance\. Available credits:/);
  assert.match(table, /Insufficient Sick Leave balance\. Available credits:/);
  // Text remarks align as text; amounts stay centered.
  assert.match(css, /\.leave-inline-input--text \{[^}]*text-align: left;/);
});

test("a saved row can be deleted with a required reason", () => {
  const api = readFileSync(new URL("api/leaveApi.js", root), "utf8");
  const yearSection = readFileSync(
    new URL("components/LeaveYearSection.jsx", root),
    "utf8"
  );

  // The menu entry opens a delete confirmation, disabled while a draft or an
  // inline edit is open so the wrong row cannot be removed.
  assert.match(table, /import ConfirmDialog from "\.\/ConfirmDialog"/);
  assert.match(table, /Delete Entry/);
  assert.match(table, /className="context-delete"/);
  assert.match(table, /const openDelete = \(record\) =>/);
  assert.match(
    table,
    /disabled=\{writeRestricted \|\| Boolean\(editingId\) \|\| Boolean\(newDraft\)\}/
  );

  // The reason is required here too; the server re-checks it.
  assert.match(table, /title="Delete this leave ledger entry\?"/);
  assert.match(table, /Reason for deleting/);
  assert.match(table, /confirmLabel="Delete"/);
  assert.match(table, /reason\.length < 5/);
  assert.match(
    table,
    /await onDeleteEntry\?\.\(deleteTarget\.id, \{ reason \}\)/
  );

  // The row leaves the ledger and both balances, and the tab refreshes.
  assert.match(api, /export async function deleteLeaveLedgerEntry/);
  assert.match(api, /method: "DELETE"/);
  assert.match(api, /leave-ledger\/\$\{encodeURIComponent\(entryId\)\}/);
  assert.match(
    tab,
    /deleteLeaveLedgerEntry\(employeeId, recordId, payload\)/
  );
  assert.match(tab, /onDeleteEntry=\{handleDeleteEntry\}/);
  assert.match(yearSection, /onDeleteEntry=\{onDeleteEntry\}/);
});
