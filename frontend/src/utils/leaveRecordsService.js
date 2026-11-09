// Frontend mock service for Leave Records.
// Backend integration: replace the in-memory store and functions below with
// real API calls (getEmployeeLeaveRecords, etc.) without changing the UI.

const ACCRUAL = { monthlyEarned: 1.25 };

// In-memory mock store keyed by employeeId.
const store = new Map();

function seed(employeeId) {
  if (store.has(employeeId)) return;
  const records = [];
  let id = 1;
  const make = (r) => ({ id: id++, employeeId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...r });

  // Previous year monthly accruals + a usage entry.
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    records.push(make({
      entryType: "leave_usage",
      effectiveDate: `2024-${mm}-01`,
      particulars: "Monthly leave credit",
      reference: "ACCRUAL",
      vlEarned: ACCRUAL.monthlyEarned, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 0,
      slEarned: ACCRUAL.monthlyEarned, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
    }));
  }
  records.push(make({
    entryType: "leave_usage",
    effectiveDate: "2024-03-15",
    particulars: "Vacation leave",
    reference: "APP-2024-001",
    vlEarned: 0, vlAbsWithPay: 2, vlAbsWithoutPay: 0, vlAdjustment: 0,
    slEarned: 0, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
  }));

  // Current year monthly accruals + usage + adjustment.
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    records.push(make({
      entryType: "leave_usage",
      effectiveDate: `2025-${mm}-01`,
      particulars: "Monthly leave credit",
      reference: "ACCRUAL",
      vlEarned: ACCRUAL.monthlyEarned, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 0,
      slEarned: ACCRUAL.monthlyEarned, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
    }));
  }
  records.push(make({
    entryType: "leave_usage",
    effectiveDate: "2025-02-10",
    particulars: "Sick leave",
    reference: "APP-2025-010",
    vlEarned: 0, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 0,
    slEarned: 0, slAbsWithPay: 3, slAbsWithoutPay: 0, slAdjustment: 0,
  }));
  records.push(make({
    entryType: "credit_adjustment",
    effectiveDate: "2025-06-01",
    particulars: "Service credit conversion",
    reference: "ADJ-2025-001",
    vlEarned: 0, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 1.25,
    slEarned: 0, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
  }));

  store.set(employeeId, records);
  // history store
  historyStore.set(employeeId, new Map());
}

const historyStore = new Map();

function getStore(employeeId) {
  if (!store.has(employeeId)) seed(employeeId);
  return store.get(employeeId);
}

function getHistoryStore(employeeId) {
  if (!historyStore.has(employeeId)) historyStore.set(employeeId, new Map());
  return historyStore.get(employeeId);
}

export function getAccrualRule() {
  return { ...ACCRUAL };
}

export function getEmployeeLeaveYears(employeeId) {
  const records = getStore(employeeId);
  const years = new Set(records.map((r) => r.effectiveDate.slice(0, 4)));
  return [...years].sort().reverse();
}

export function getEmployeeLeaveRecords(employeeId, year) {
  const records = getStore(employeeId);
  const filtered = year ? records.filter((r) => r.effectiveDate.startsWith(year)) : records;
  return filtered
    .slice()
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.id - b.id);
}

export function computeBalances(records) {
  // returns records with running vlBalance/slBalance appended
  let vl = 0;
  let sl = 0;
  return records.map((r) => {
    vl = vl + (r.vlEarned || 0) + (r.vlAdjustment || 0) - (r.vlAbsWithPay || 0);
    sl = sl + (r.slEarned || 0) + (r.slAdjustment || 0) - (r.slAbsWithPay || 0);
    return { ...r, vlBalance: Number(vl.toFixed(3)), slBalance: Number(sl.toFixed(3)) };
  });
}

export function getEmployeeLeaveBalance(employeeId) {
  const records = getStore(employeeId).slice().sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.id - b.id);
  const computed = computeBalances(records);
  const last = computed[computed.length - 1];
  return { vl: last ? last.vlBalance : 0, sl: last ? last.slBalance : 0 };
}

export function createLeaveRecord(employeeId, payload) {
  const records = getStore(employeeId);
  const rec = {
    id: Math.max(0, ...records.map((r) => r.id)) + 1,
    employeeId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    vlEarned: 0, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 0,
    slEarned: 0, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
    ...payload,
  };
  records.push(rec);
  return rec;
}

export function updateLeaveRecord(employeeId, recordId, payload, reason) {
  const records = getStore(employeeId);
  const idx = records.findIndex((r) => r.id === recordId);
  if (idx === -1) throw new Error("Record not found");
  const old = { ...records[idx] };
  const hs = getHistoryStore(employeeId);
  if (!hs.has(recordId)) hs.set(recordId, []);
  hs.get(recordId).push({ at: new Date().toISOString(), reason, before: old, after: { ...old, ...payload } });
  records[idx] = { ...records[idx], ...payload, updatedAt: new Date().toISOString() };
  return records[idx];
}

export function getLeaveRecordHistory(employeeId, recordId) {
  const hs = getHistoryStore(employeeId);
  return hs.get(recordId) || [];
}

export function getLeaveRecordById(employeeId, recordId) {
  return getStore(employeeId).find((r) => r.id === recordId) || null;
}

export const LEAVE_ENTRY_TYPES = [
  { value: "leave_usage", label: "Leave Usage" },
  { value: "credit_adjustment", label: "Leave Credit Adjustment" },
  { value: "balance_correction", label: "Leave Balance Correction" },
];

export const LEAVE_CATEGORIES = [
  { value: "VL", label: "Vacation Leave (VL)" },
  { value: "SL", label: "Sick Leave (SL)" },
];
