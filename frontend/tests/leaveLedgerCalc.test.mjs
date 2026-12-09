import test from "node:test";
import assert from "node:assert/strict";

import {
  absenceWithPayOf,
  amountError,
  hasLeaveLine,
  ledgerStartBalances,
  projectLedger,
} from "../src/utils/leaveLedgerCalc.js";

// A ledger row is the backend's grouped record: `transactions` lists the leave
// lines the entry actually holds.
const vlLine = { leaveLedgerId: 1, leaveType: "VL" };
const slLine = { leaveLedgerId: 2, leaveType: "SL" };

const groupedRow = (overrides = {}) => ({
  id: "row-1",
  transactions: [vlLine, slLine],
  ...overrides,
});

const balances = (rows, key) => rows.map((row) => row[key]);

test("VL/FL feeds the Vacation Leave absence and leaves Sick Leave alone", () => {
  const row = groupedRow({ vlFlDays: 1, slDays: 0, vlAbsWithPay: 0, slAbsWithPay: 0 });
  assert.equal(absenceWithPayOf(row, "VL"), 1);
  assert.equal(absenceWithPayOf(row, "SL"), 0);
});

test("an amount folded into the saved VL absence survives reload", () => {
  const row = groupedRow({ vlFlDays: 2, vlAbsWithPay: 3, slAbsWithPay: 0 });
  assert.equal(absenceWithPayOf(row, "VL"), 3);
  assert.equal(absenceWithPayOf(row, "SL"), 0);
});

test("SL feeds the Sick Leave absence and leaves Vacation Leave alone", () => {
  const row = groupedRow({ vlFlDays: 0, slDays: 1, vlAbsWithPay: 0, slAbsWithPay: 0 });
  assert.equal(absenceWithPayOf(row, "VL"), 0);
  assert.equal(absenceWithPayOf(row, "SL"), 1);
});

test("VL/FL and SL can both deduct in the same row", () => {
  const row = groupedRow({ vlFlDays: 1, slDays: 1, vlAbsWithPay: 0, slAbsWithPay: 0 });
  assert.equal(absenceWithPayOf(row, "VL"), 1);
  assert.equal(absenceWithPayOf(row, "SL"), 1);
});

test("balance = previous balance + earned - absence, per leave type", () => {
  // The screenshot case: opening 0.000, earned 1.000, deduction 1.000 -> 0.000.
  const rows = projectLedger(
    [groupedRow({ vlEarned: 1, slEarned: 1, vlFlDays: 1, slDays: 1, vlBalance: 0, slBalance: 0 })],
    { vl: 0, sl: 0 }
  );
  assert.deepEqual(balances(rows, "vlBalance"), [0]);
  assert.deepEqual(balances(rows, "slBalance"), [0]);

  // Opening 2.500 + 1.250 - 1.000 = 2.750.
  const carried = projectLedger(
    [groupedRow({ vlEarned: 1.25, slEarned: 1.25, vlFlDays: 1, slDays: 1 })],
    { vl: 2.5, sl: 2.5 }
  );
  assert.deepEqual(balances(carried, "vlBalance"), [2.75]);
  assert.deepEqual(balances(carried, "slBalance"), [2.75]);
});

test("VL and SL balances never borrow from each other", () => {
  // Same opening, but only Vacation Leave earns and only Sick Leave is used.
  const rows = projectLedger(
    [groupedRow({ vlEarned: 3, slEarned: 0.5, vlFlDays: 0, slDays: 1 })],
    { vl: 1, sl: 1 }
  );
  assert.deepEqual(balances(rows, "vlBalance"), [4]);
  assert.deepEqual(balances(rows, "slBalance"), [0.5]);
});

test("a loaded record does not count its Particulars twice", () => {
  // A saved row already carries both the count and the matching absence; the
  // deduction must be applied once, never added together.
  const row = groupedRow({ vlFlDays: 1, vlAbsWithPay: 1, vlEarned: 1, vlBalance: 0 });
  assert.equal(absenceWithPayOf(row, "VL"), 1);
  assert.deepEqual(balances(projectLedger([row], { vl: 0 }), "vlBalance"), [0]);
});

test("a Particulars count deducts only a leave type the entry actually holds", () => {
  // The five day counts are shared by the whole entry, so a VL-only row also
  // carries an SL count. It must not invent a Sick Leave deduction (the
  // reported phantom -1.000 on a Vacation Leave row).
  const vlOnly = {
    id: "vl-only",
    transactions: [vlLine],
    vlEarned: 1,
    slEarned: 0,
    vlFlDays: 1,
    slDays: 1,
    vlAbsWithPay: 1,
    slAbsWithPay: 0,
  };
  assert.equal(hasLeaveLine(vlOnly, "SL"), false);
  assert.equal(absenceWithPayOf(vlOnly, "VL"), 1);
  assert.equal(absenceWithPayOf(vlOnly, "SL"), 0);
  const [row] = projectLedger([vlOnly], { vl: 0, sl: 0 });
  assert.equal(row.vlBalance, 0);
  assert.equal(row.slBalance, 0);

  // A grouped entry holds both lines, so both counts deduct.
  const grouped = groupedRow({ vlFlDays: 1, slDays: 1, vlAbsWithPay: 0, slAbsWithPay: 0 });
  assert.equal(absenceWithPayOf(grouped, "VL"), 1);
  assert.equal(absenceWithPayOf(grouped, "SL"), 1);
});

test("amount validation accepts empty, integer and decimal inputs", () => {
  for (const value of ["", "  ", null, undefined]) {
    assert.equal(amountError(value, "Absence without pay"), null);
  }
  for (const value of ["0", "1", "1.5", "0.001", 2, 1.25]) {
    assert.equal(amountError(value, "Absence without pay"), null);
  }
  assert.equal(amountError("abc", "Absence without pay"), "Absence without pay must be a valid number.");
  assert.equal(amountError("1.2.3", "Earned credits"), "Earned credits must be a valid number.");
  assert.equal(amountError("-1", "VL/FL days"), "VL/FL days must not be negative.");
});

test("editing an earlier row recalculates every following balance", () => {
  const rows = [
    groupedRow({ id: "nov", vlEarned: 1, slEarned: 1, vlFlDays: 0, slDays: 0, vlBalance: 1, slBalance: 1 }),
    groupedRow({ id: "dec", vlEarned: 1.25, slEarned: 1.25, vlFlDays: 0, slDays: 1, vlBalance: 2.25, slBalance: 1.25 }),
    groupedRow({ id: "jan", vlEarned: 1.25, slEarned: 1.25, vlFlDays: 0, slDays: 0, vlBalance: 3.5, slBalance: 2.5 }),
  ];
  const start = ledgerStartBalances(rows);
  assert.deepEqual(start, { vl: 0, sl: 0 });
  assert.deepEqual(balances(projectLedger(rows, start), "slBalance"), [1, 1.25, 2.5]);

  // Typing 1 in November's VL/FL deducts that day and shifts every later VL
  // balance, while the SL balances are untouched.
  const edited = rows.map((row) => (row.id === "nov" ? { ...row, vlFlDays: 1 } : row));
  const projected = projectLedger(edited, start);
  assert.deepEqual(balances(projected, "vlBalance"), [0, 1.25, 2.5]);
  assert.deepEqual(balances(projected, "slBalance"), [1, 1.25, 2.5]);
});

test("the opening balance comes from the saved first row, not from zero", () => {
  const records = [
    groupedRow({ id: "a", vlEarned: 1, slEarned: 0, vlAbsWithPay: 0, slAbsWithPay: 0, vlBalance: 5, slBalance: 2 }),
    groupedRow({ id: "b", vlEarned: 0, slEarned: 0, vlFlDays: 2, slDays: 0 }),
  ];
  assert.deepEqual(ledgerStartBalances(records), { vl: 4, sl: 2 });
  const rows = projectLedger(records, ledgerStartBalances(records));
  assert.deepEqual(balances(rows, "vlBalance"), [5, 3]);
});

test("empty and malformed values read as zero, never NaN", () => {
  assert.equal(absenceWithPayOf({ vlFlDays: "", vlAbsWithPay: "" }, "VL"), 0);
  assert.equal(absenceWithPayOf({ vlFlDays: "abc", vlAbsWithPay: "1" }, "VL"), 1);
  assert.equal(absenceWithPayOf({}, "SL"), 0);
  const [row] = projectLedger([{ id: "a", vlEarned: "", vlAbsWithPay: "" }]);
  assert.equal(row.vlBalance, 0);
});

test("three-decimal values keep their precision through the running balance", () => {
  const rows = projectLedger([
    groupedRow({ id: "a", vlEarned: 1.25, vlAbsWithPay: 0.25 }),
    groupedRow({ id: "b", vlEarned: 1.255, vlAbsWithPay: 0.005 }),
  ]);
  assert.deepEqual(balances(rows, "vlBalance"), [1, 2.25]);
});

test("a deduction larger than the credits is negative and carries into the next row", () => {
  const rows = projectLedger(
    [
      groupedRow({ id: "a", vlFlDays: 2, vlEarned: 0.5 }),
      groupedRow({ id: "b", vlEarned: 1, vlFlDays: 0 }),
    ],
    { vl: 0, sl: 0 }
  );
  assert.equal(rows[0].vlAbsWithPay, 2);
  assert.equal(rows[0].vlEarned, 0.5);
  // 0 + 0.5 - 2 = -1.5, then -1.5 + 1 - 0 = -0.5.
  assert.deepEqual(balances(rows, "vlBalance"), [-1.5, -0.5]);
  // A negative opening balance is preserved so the row math still holds.
  assert.deepEqual(ledgerStartBalances([groupedRow({ vlBalance: -2, slBalance: -1 })]), {
    vl: -2,
    sl: -1,
  });
});

test("the single-line / grouped ledger shape computes the real rows correctly", () => {
  // The live ledger: a VL-only November row, then a grouped VL+SL December row.
  const rows = [
    {
      id: "nov",
      transactions: [vlLine],
      vlEarned: 1,
      slEarned: 0,
      vlFlDays: 1,
      slDays: 1,
      vlAbsWithPay: 1,
      slAbsWithPay: 0,
      vlBalance: 0,
      slBalance: 0,
    },
    {
      id: "dec",
      transactions: [vlLine, slLine],
      vlEarned: 0,
      slEarned: 0,
      vlFlDays: 1,
      slDays: 1,
      vlAbsWithPay: 1,
      slAbsWithPay: 1,
      vlBalance: -1,
      slBalance: -1,
    },
  ];
  const projected = projectLedger(rows);
  // November: VL 1 - 1 = 0; SL has no line, so its count does not deduct.
  assert.deepEqual(balances(projected, "vlBalance"), [0, -1]);
  assert.deepEqual(balances(projected, "slBalance"), [0, -1]);
});
