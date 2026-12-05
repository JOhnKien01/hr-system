// Frontend-only projection of the leave ledger.
//
// The saved records already carry the server's running balance, but while a
// row is being edited the table has to behave like a spreadsheet: the matching
// PARTICULARS day count feeds the leave type's "Abs Und w/ Pay" cell and every
// following balance is re-derived from the previous row.
//
// Nothing here is persisted - the saved payloads are still the source of
// truth, and the server recalculates the same balances when an entry is saved.

const ABSENCE_KEY = { VL: "vlAbsWithPay", SL: "slAbsWithPay" };

// FL/ML (vlFlDays), VL (vlDays) and UT (utDays) all describe Vacation Leave
// deductions that add up; SL (slDays) describes a Sick Leave one. SPL, WL and
// Others (number) have no linked deduction of their own.
const PARTICULAR_KEY = { VL: "vlFlDays", SL: "slDays" };
const VL_PARTICULAR_KEYS = ["vlFlDays", "vlDays", "utDays"];

function toNumber(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function round3(value) {
  return Number(value.toFixed(3));
}

// A ledger record lists the leave lines it actually holds (the backend groups
// the VL and SL lines of one entry under the same record). The five day counts
// are stored on every line of the entry, so an SL count on a Vacation-Leave-only
// entry must not invent a Sick Leave deduction - only a leave type the entry
// contains can be deducted.
export function hasLeaveLine(record, leaveType) {
  const lines = record?.transactions;
  if (!Array.isArray(lines) || lines.length === 0) return true;
  return lines.some((line) => line?.leaveType === leaveType);
}

function hasValue(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

// Shared numeric-field rule for the ledger forms. An empty input means zero:
// the amount is optional and a row the office never filled must not fail as an
// invalid number. Only a non-empty value that is not a finite, non-negative
// number is an error, so integers and decimals both pass.
export function amountError(value, label) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === "") return null;
  const number = Number(text);
  if (!Number.isFinite(number)) return `${label} must be a valid number.`;
  if (number < 0) return `${label} must not be negative.`;
  return null;
}

// The linked PARTICULARS day counts, or null when none of them is filled. VL
// adds up FL/ML, VL and UT; SL uses its own count.
export function linkedParticularsDays(record, leaveType) {
  if (leaveType === "VL") {
    let total = 0;
    let has = false;
    for (const key of VL_PARTICULAR_KEYS) {
      const value = record?.[key];
      if (value === null || value === undefined || value === "") continue;
      const days = Number(value);
      if (!Number.isFinite(days)) continue;
      total += days;
      has = true;
    }
    return has ? total : null;
  }
  const key = PARTICULAR_KEY[leaveType];
  if (!key) return null;
  const value = record?.[key];
  if (value === null || value === undefined || value === "") return null;
  const days = Number(value);
  return Number.isFinite(days) ? days : null;
}

// One source of truth per deduction: a filled PARTICULARS count replaces the
// matching absence (it is the same number, never added on top of it), while a
// row without a count - or without a line of that leave type - keeps the
// absence that was entered directly. A stored absence already carrying an
// added amount (the Others number is folded into the VL one on save) wins over
// the bare count so the saved balance is not undone on the next load.
export function absenceWithPayOf(record, leaveType) {
  const linked = linkedParticularsDays(record, leaveType);
  if (linked !== null && hasLeaveLine(record, leaveType)) {
    return Math.max(linked, toNumber(record?.[ABSENCE_KEY[leaveType]]));
  }
  return toNumber(record?.[ABSENCE_KEY[leaveType]]);
}

// The balance before the first displayed row, recovered from that row's saved
// balance so balances carried over from earlier years are preserved. It uses
// the absence the server actually stored, because that is what the saved
// balance was computed from.
function baseOf(record, balanceKey, earnedKey, absenceKey) {
  if (!record || !hasValue(record[balanceKey])) return 0;
  return round3(
    Number(record[balanceKey]) - (toNumber(record[earnedKey]) - toNumber(record[absenceKey]))
  );
}

export function ledgerStartBalances(records) {
  const first = Array.isArray(records) && records.length ? records[0] : null;
  return {
    vl: baseOf(first, "vlBalance", "vlEarned", "vlAbsWithPay"),
    sl: baseOf(first, "slBalance", "slEarned", "slAbsWithPay"),
  };
}

// Derived rows in the ledger's display shape: linked absences applied and both
// balances computed sequentially (previous balance + earned - absence). VL and
// SL run independently - one type's earned/absence never touches the other's
// balance - and a balance may be negative when a deduction exceeds the credits
// available; that deficit is what the next row carries.
// `startBalances` must come from the untouched server records; when a draft
// edits the first row, its changed values must not move the starting balance.
export function projectLedger(records, startBalances) {
  const list = Array.isArray(records) ? records : [];
  if (!list.length) return [];
  const start = startBalances || ledgerStartBalances(list);
  const running = { VL: toNumber(start.vl), SL: toNumber(start.sl) };

  return list.map((record) => {
    const vlEarned = toNumber(record?.vlEarned);
    const slEarned = toNumber(record?.slEarned);
    const vlAbsence = absenceWithPayOf(record, "VL");
    const slAbsence = absenceWithPayOf(record, "SL");

    running.VL = round3(running.VL + vlEarned - vlAbsence);
    running.SL = round3(running.SL + slEarned - slAbsence);

    return {
      ...record,
      vlEarned,
      vlAbsWithPay: vlAbsence,
      vlBalance: running.VL,
      slEarned,
      slAbsWithPay: slAbsence,
      slBalance: running.SL,
    };
  });
}
