import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const table = readFileSync(new URL("components/leave/LeaveLedgerTable.jsx", root), "utf8");
const tab = readFileSync(new URL("components/leave/LeaveRecordsTab.jsx", root), "utf8");
const cards = readFileSync(new URL("components/leave/LeaveSummaryCards.jsx", root), "utf8");
const css = readFileSync(
  new URL("styles/components/LeaveRecords.css", root),
  "utf8"
);
const rangeUtil = readFileSync(new URL("utils/leaveCredit.js", root), "utf8");
const tableIIIUtil = readFileSync(new URL("utils/tableIII.js", root), "utf8");
const rangePicker = readFileSync(
  new URL("components/leave/LeaveDateRangePicker.jsx", root),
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
  assert.match(table, /if \(Object\.keys\(nextErrors\)\.length > 0\) \{/);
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
    /<th colSpan=\{7\} className="leave-colgroup">Particulars<\/th>/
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
  // Date & Action holds no text input: one icon opens the leave-date picker and
  // the dates/remarks appear only after they exist.
  assert.doesNotMatch(table, /aria-label="Taken on"/);
  assert.match(table, /<LeaveDateRangePicker/);
  assert.doesNotMatch(table, /placeholder="Enter leave application remarks\.\.\."/);
  assert.match(table, /className="leave-dates-trigger"/);
  assert.match(table, /title="Select Leave Dates"/);
  assert.doesNotMatch(table, /No leave dates selected/);
  assert.doesNotMatch(table, /leave-particular-dates-button/);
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
  assert.match(grid, /tbody td[^{]*\{\s*border: 1px solid #000;/);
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

  assert.match(css, /\.leave-col-period \{ width: 10%; \}/);
  for (const col of ["vlfl", "sl", "vl", "spl", "wl", "ut"]) {
    assert.match(css, new RegExp(`\\.leave-col-part-${col} \\{ width: 4%; \\}`));
  }
  assert.match(css, /\.leave-col-part-others \{ width: 5%; \}/);
  // Date & Action is wide enough for the wrapping date chips; the final action
  // column only needs room for the save/cancel pair.
  assert.match(css, /\.leave-col-date-action \{ width: 14%; \}/);
  assert.match(css, /\.leave-col-actions \{ width: 4%; \}/);
  // Corresponding VL and SL columns stay equally wide.
  for (const [col, width] of [
    ["earned", "5"],
    ["abs-w-pay", "6"],
    ["balance", "5.5"],
    ["abs-w-o-pay", "5"],
  ]) {
    const escaped = width.replace(".", "\\.");
    assert.match(css, new RegExp(`\\.leave-col-vl-${col} \\{ width: ${escaped}%; \\}`));
    assert.match(css, new RegExp(`\\.leave-col-sl-${col} \\{ width: ${escaped}%; \\}`));
  }
  // The columns add up to the full width, so the table never overflows.
  const widths = [...css.matchAll(/\.leave-col-[\w-]+ \{ width: ([\d.]+)%; \}/g)]
    .map((match) => Number(match[1]));
  assert.equal(widths.length, 18);
  assert.ok(Math.abs(widths.reduce((total, value) => total + value, 0) - 100) < 0.001);
});

test("Period and Date & Action are compact icon triggers", () => {
  // Period: compact trigger with the short helper and a tooltip, never the old
  // long "Select date range" label. A chosen period shows one consolidated
  // range with the full month name.
  assert.match(rangePicker, /CalendarDays/);
  assert.match(rangePicker, /title="Select covered period"/);
  assert.match(rangePicker, /\{label \|\| "Select period"\}/);
  assert.match(rangePicker, /fullRangeLabel\(startDate, endDate\)/);
  assert.doesNotMatch(rangePicker, /Select date range/);
  // The Period cell holds only the trigger: no separate "Earned" readout line.
  assert.doesNotMatch(rangePicker, /leave-range-readout/);
  // Date & Action: an icon plus a short label and colored per-particular
  // lines, no input box and no permanent "No leave dates selected" text.
  assert.match(table, /function LeaveDatesSummary\(/);
  assert.match(table, /particularDateGroups\(dates\)/);
  assert.match(table, /title="Select Leave Dates"/);
  assert.match(table, /sharedRemarkText\(remarks\)/);
  assert.match(css, /--leave-particular-color/);
  // The trigger now carries a short label, so it is sized by its content
  // instead of being a fixed 28px square.
  assert.match(css, /\.leave-dates-trigger \{[^}]*height: 28px;/);
  assert.match(table, /leave-dates-trigger__label/);
  // Saved dates wrap instead of being cut off, and the Period column is one
  // full-month label rather than a month heading plus an abbreviated range.
  assert.match(css, /\.leave-dates-line-value \{[^}]*white-space: normal;/);
  assert.doesNotMatch(css, /\.leave-dates-line-value \{[^}]*text-overflow: ellipsis;/);
  assert.match(table, /fullRangeLabel\(record\.periodStart, record\.periodEnd\)/);
  assert.doesNotMatch(table, /leave-period-range/);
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

test("the total balance footer keeps SL under its own balance column", () => {
  const footer = /<tfoot>([\s\S]*?)<\/tfoot>/.exec(table)?.[1] ?? "";
  const cells = [...footer.matchAll(/<td\b[^>]*>/g)].map((match) => match[0]);
  assert.equal(cells.length, 5);
  assert.match(footer, /TOTAL BALANCE/);
  // Period + 7 particulars + VL Earned + VL Abs w/ Pay = 10 columns.
  assert.match(cells[0], /colSpan=\{10\}/);
  assert.match(cells[1], /leave-balance--vl/); // column 11
  assert.match(cells[2], /colSpan=\{3\}/); // columns 12-14
  assert.match(cells[3], /leave-balance--sl/); // column 15
  assert.match(cells[4], /colSpan=\{3\}/); // columns 16-18
  assert.doesNotMatch(footer, /<td \/>/);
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
  for (const label of ["FL/ML", "SL", "VL", "SPL", "WL", "UT", "Others"]) {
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
  // The day counts travel with both the create and the edit payloads.
  assert.equal(
    (
      table.match(
        /Object\.fromEntries\(\s*PARTICULARS_FIELDS\.map\(\(\{ key, text \}\) =>/g,
      ) || []
    ).length,
    2,
  );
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

test("editing a saved row restores its covered period and ledger month", () => {
  assert.match(table, /period: \(values\.startDate \|\| record\?\.period \|\| ""\)\.slice\(0, 7\)/);
  // The month select is gone: the covered-period picker is the only way to file
  // a row into a month, and it never invents or rewrites the date.
  assert.doesNotMatch(table, /MonthSelect/);
  assert.doesNotMatch(table, /updateEditPeriod|updateNewPeriod/);
  assert.doesNotMatch(table, /<option/);
  assert.doesNotMatch(table, /updateEditDate/);
  assert.match(table, /startDate: dateInputValue\(/);
  assert.match(table, /record\?\.periodStart \|\| record\?\.dateTaken/);
  assert.match(table, /record\?\.periodEnd/);
  // The period is picked and shown as a month word, never "YYYY-MM".
  assert.doesNotMatch(table, /type="month"/);
  assert.match(table, /formatMonthName\(record\.effectiveDate \|\| record\.period\)/);
  assert.match(table, /errors\.period/);
  // The period must agree with the covered month, and the stored dates travel
  // with the payload.
  assert.match(table, /errors\.period = "The period must match the covered month\."/);
  assert.match(table, /periodStart: typedDate\(draft\.startDate\)/);
  assert.match(table, /period: draft\.period/);
});

test("the Period cell carries the covered-period range picker", () => {
  assert.match(table, /<LeaveDateRangePicker/);
  // The picker lives in the Period cell (it decides the ledger month), not in
  // the Date & Action remarks cell.
  assert.ok(
    table.indexOf("<LeaveDateRangePicker") <
      table.indexOf('className="leave-date leave-date-action"')
  );
  assert.match(table, /startDate=\{draft\.startDate\}/);
  assert.match(table, /endDate=\{draft\.endDate\}/);
  assert.match(table, /daysPresent=\{draft\.daysPresent\}/);
  assert.match(table, /onChange=\{updateDraftRange\}/);
  assert.match(table, /onRangeChange=\{updateNewRange\}/);
  // The calendar itself highlights the inclusive range.
  assert.match(rangePicker, /iso >= startDate && iso <= endDate/);
  assert.match(rangePicker, /leave-range-day--in-range/);
  // An end before the start restarts the range instead of being accepted.
  assert.match(rangePicker, /if \(iso < startDate\)/);
  // Inclusive span and the overlap rule live in one shared util.
  assert.match(rangeUtil, /export function calendarDaysInRange/);
  assert.match(rangeUtil, /aStart <= bEnd && bStart <= aEnd/);
  // The stored values are normalized to the API's YYYY-MM-DD form, and a blank
  // date still saves nothing rather than today's date.
  assert.match(table, /function typedDate/);
  assert.match(table, /date\.getUTCDate\(\) !== day/);
  assert.match(table, /effectiveDate: typedDate\(draft\.startDate\)/);
  assert.match(table, /effectiveDate: typedDate\(newDraft\.startDate\)/);
  assert.match(table, /if \(!text\) return null;/);
  // No native date input, and never today's date as a default.
  assert.doesNotMatch(table, /type="date"/);
  assert.doesNotMatch(table, /startDate: new Date/);
});

test("the summary shows only Start, End and Earned", () => {
  // No Days Present field and no separate Table III row: the computed credit is
  // the Earned value.
  assert.doesNotMatch(rangePicker, /Days Present/);
  assert.doesNotMatch(rangePicker, /Applicable Table III Credit/);
  assert.doesNotMatch(rangePicker, /VL Earned/);
  assert.match(rangePicker, /<span>Start Date<\/span>/);
  assert.match(rangePicker, /<span>End Date<\/span>/);
  assert.match(rangePicker, /<span>Earned<\/span>/);
  assert.match(rangePicker, /earnedText/);
  // The Earned figure lives in the popup summary only; the Period cell keeps
  // just its trigger.
  assert.doesNotMatch(rangePicker, /`Earned \$\{earnedText\}`/);
  // The days present calculation is untouched - only its display is gone.
  assert.match(rangePicker, /getLeaveAttendance/);
  assert.match(rangePicker, /daysPresent: String\(/);
  // Its read-only field is gone too; the credit is now live, so there is no
  // separate recalculate control.
  assert.doesNotMatch(rangePicker, /leave-range-days-present/);
  assert.doesNotMatch(rangePicker, /leave-range-recalc/);
});

test("the covered-period credit is mirrored to the row's other leave line", () => {
  // The value being saved is what the other line receives, range or not...
  assert.match(table, /const creditEarned = toNum\(draft\.earned\) > 0/);
  // ...both earned cells show it while the row is edited...
  assert.match(table, /const earnedMirror = \(record\) =>/);
  assert.match(table, /earnedMirror\(record\) \?\? Number\(record\.slEarned/);
  // ...and a grouped row sends the same earned to its sibling line.
  assert.match(table, /const mirrorEarned = \(type\) =>/);
  assert.match(table, /earned: mirrorEarned\(line\.leaveType\)/);
  assert.match(
    table,
    /derivedAbsence\(line\.leaveType\) !== storedAbsence\(line\.leaveType\) \|\|/
  );
  // A new row already fills both earned cells from one computed credit.
  assert.match(table, /earnedKeys: \["vlEarned", "slEarned"\]/);
});

test("the calendar header opens a month and year panel", () => {
  // The header is a button with a caret, and it swaps the grid for the panel.
  assert.match(rangePicker, /className="leave-range-nav__label"/);
  assert.match(rangePicker, /<ChevronDown size=\{13\} \/>/);
  assert.match(rangePicker, /onClick=\{openMonths\}/);
  assert.match(rangePicker, /mode === "months"/);
  assert.match(rangePicker, /setMode\("months"\)/);
  // All twelve months in one grid, the active one highlighted.
  assert.match(rangePicker, /MONTH_NAMES\.map\(\(name, index\)/);
  assert.match(rangePicker, /name\.slice\(0, 3\)/);
  assert.match(rangePicker, /leave-range-month--active/);
  // Year navigation - no month-by-month clicking, no invented year.
  assert.match(rangePicker, /setPanelYear\(\(year\) => year - 1\)/);
  assert.match(rangePicker, /setPanelYear\(\(year\) => year \+ 1\)/);
  // Picking a month returns to that month's calendar and keeps the range.
  assert.match(rangePicker, /const showMonth = \(month\) => \{/);
  assert.match(rangePicker, /setView\(\{ year: panelYear, month \}\)/);
  // Opening the picker always starts on the calendar.
  assert.match(rangePicker, /setMode\("days"\)/);
  // Styling comes from the shared stylesheet, in the system's four-column grid.
  assert.match(css, /\.leave-range-month-grid \{[\s\S]*?repeat\(4, 1fr\)/);
  assert.match(css, /\.leave-range-month--active/);
  assert.match(css, /\.leave-range-nav__label/);
});

test("an older backend falls back to the loaded ledger rows", () => {
  // A 404 means the attendance route is not deployed: the picker stops calling
  // it and derives the same figure from the rows the table already loaded, so
  // the Earned credit still computes.
  assert.match(rangePicker, /localAttendance/);
  assert.match(rangePicker, /failure\?\.status === 404/);
  assert.match(rangePicker, /endpointRef\.current = false/);
  assert.match(rangePicker, /attendanceRows/);
  assert.match(table, /attendanceRows=\{records\}/);
});

test("days present is calculated from records, never typed in", () => {
  // Picking a period asks the server for the derived figure; the range handler
  // lives in a ref, so the request can never re-trigger itself.
  assert.match(rangePicker, /getLeaveAttendance/);
  assert.match(
    rangePicker,
    /\[\s*employeeId,\s*startDate,\s*endDate,\s*rangeReady,\s*requestKey,\s*attendanceRows,?\s*\]/
  );
  // The response is keyed to the period it belongs to, so an older result can
  // never overwrite the current one.
  assert.match(rangePicker, /attendance\?\.key === requestKey/);
  assert.match(rangePicker, /onChangeRef\.current\?\.\(\{/);
  assert.match(rangePicker, /requestRef\.current !== request/);
  // Read-only: no number input for days present, and no manual refresh since
  // the credit is live.
  assert.doesNotMatch(rangePicker, /type="number"/);
  assert.doesNotMatch(rangePicker, /leave-range-recalc/);
  // A calculation that cannot be verified says so instead of assuming days.
  assert.match(rangePicker, /Calculating…/);
  assert.match(rangePicker, /Cannot yet be verified/);
  assert.match(rangePicker, /attendance records are unavailable/);
  // The employee id travels from the tab down to the picker.
  assert.match(tab, /employeeId=\{employeeId\}/);
  assert.match(table, /employeeId=\{employeeId\}/);
  assert.match(
    table,
    /employeeId=\{employeeId\}\r?\n\s+attendanceRows=\{records\}\r?\n\s+startDate=\{draft\.startDate\}/
  );
});

test("the exact Table III reference drives the earned credit", () => {
  // 61 strict half-day entries in one shared file, no interpolation.
  assert.match(tableIIIUtil, /shared\/tableIII\.json/);
  assert.match(tableIIIUtil, /TABLE_III_ENTRY_COUNT = 61/);
  assert.match(tableIIIUtil, /const credit = TABLE_III\[key\];/);
  assert.doesNotMatch(tableIIIUtil, /1\.25 \/ 30|\/ 30 \*/);
  assert.match(rangeUtil, /STANDARD_MONTHLY_CREDIT = 1\.25/);
  assert.match(rangeUtil, /vlHasNoCreditsLeft/);
  assert.match(rangeUtil, /daysPresentError/);
  // The picked days present fill the Vacation Leave earned field, and the
  // month is derived from the range rather than a fixed monthly value.
  assert.match(table, /const computed = computeLeaveCredit\(\{/);
  assert.match(table, /next\[key\] = value;/);
  assert.match(table, /earnedKeys: \["vlEarned", "slEarned"\]/);
  assert.match(table, /earnedKeys: \["earned"\]/);
  assert.match(table, /periodStart: typedDate\(draft\.startDate\)/);
  assert.match(table, /daysPresent: hasDaysPresent\(draft\.daysPresent\)/);
  // Overlapping credited periods are refused before the request is sent.
  assert.match(table, /overlapsCreditedPeriod/);
  assert.match(table, /This covered period overlaps an existing credited period/);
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

test("a new row starts with both earned fields blank", () => {
  const start = table.indexOf("function emptyNewDraft");
  const draft = table.slice(start, table.indexOf("\n}", start));
  assert.doesNotMatch(table, /const DEFAULT_SL_EARNED/);
  // Neither leave type carries a fixed 1.250 credit: the picker fills both.
  assert.match(draft, /vlEarned: ""/);
  assert.match(draft, /slEarned: ""/);
  // Blank stays blank: no date and no 0.000 are typed in for the user.
  assert.match(draft, /startDate: ""/);
  assert.match(draft, /endDate: ""/);
  assert.match(draft, /daysPresent: ""/);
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

test("no month dropdown remains in the covered-period column", () => {
  // The old month/year dropdown, its option generator and its years helper are
  // gone; the picker alone decides the month (from the range start date).
  assert.doesNotMatch(table, /MonthSelect/);
  assert.doesNotMatch(table, /function periodYears/);
  assert.doesNotMatch(table, /monthYearOf/);
  assert.doesNotMatch(table, /MONTH_NAMES/);
  assert.doesNotMatch(table, /aria-label="Period"/);
  assert.doesNotMatch(tab, /periodYears=/);
  // The ledger month still comes from the picked range, never a hardcoded year.
  assert.match(table, /rangeMonth\(patch\.startDate\)/);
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
    new URL("components/leave/LeaveYearSection.jsx", root),
    "utf8"
  );

  // The menu entry opens a delete confirmation, disabled while a draft or an
  // inline edit is open so the wrong row cannot be removed.
  assert.match(table, /import ConfirmDialog from "..\/ui\/ConfirmDialog"/);
  assert.match(table, /Delete Entry/);
  assert.match(table, /className="context-delete"/);
  assert.match(table, /const openDelete = \(record\) =>/);
  assert.match(
    table,
    /disabled=\{\(readOnly \|\| suspensionRestricted \|\| isRowSuspensionRestricted\(contextMenu\.record\)\) \|\| Boolean\(editingId\) \|\| Boolean\(newDraft\)\}/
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
