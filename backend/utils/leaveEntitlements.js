// Annual leave entitlements for categories that have no ledger account of
// their own (FL/ML, SPL, Wellness). The allowance is configured in Settings;
// the used days are read from the informational PARTICULARS columns on
// employee_leave_ledger. None of this touches the VL/SL balance formula.

const MAX_ENTITLEMENT_DAYS = 9999999.999;

// Only these ledger columns may be read through the configured mapping.
const DAYS_COLUMNS = new Set([
  'vl_fl_days',
  'sl_days',
  'spl_days',
  'wl_days',
  'others_days',
]);

// The office's standard annual allotment. The rows are created with 0 days so
// nothing is invented, which means a stored 0 is "not configured yet" rather
// than "no days allowed": the overview shows these figures until Settings saves
// a value, and every value above 0 from Settings wins.
const DEFAULT_ANNUAL_DAYS = { FL_ML: 5, SPL: 3, WL: 5 };

// The three tracked categories, in the order the overview renders them. They are
// listed here so the card always shows all of them, even on a database where the
// entitlements row is missing or was never migrated.
const TRACKED_CATEGORIES = [
  { code: 'FL_ML', label: 'FL/ML', daysColumn: 'vl_fl_days' },
  { code: 'SPL', label: 'SPL', daysColumn: 'spl_days' },
  { code: 'WL', label: 'Wellness Leave', daysColumn: 'wl_days' },
];

async function loadEntitlements(db) {
  const [rows] = await db.query(
    `SELECT leave_code, label, days_column, annual_days, sort_order, updated_by, updated_at
       FROM leave_type_entitlements
      ORDER BY sort_order, entitlement_id`
  );
  return rows.map((row) => {
    const configured = Number(row.annual_days);
    return {
      code: row.leave_code,
      label: row.label,
      daysColumn: DAYS_COLUMNS.has(row.days_column) ? row.days_column : null,
      // `total` is the effective allowance: the configured value, or the
      // standard allotment while the row is still unconfigured.
      total: configured > 0 ? configured : DEFAULT_ANNUAL_DAYS[row.leave_code] ?? 0,
      configured: configured > 0,
      sortOrder: Number(row.sort_order),
      updatedBy: row.updated_by || null,
      updatedAt: row.updated_at || null,
    };
  });
}

// A grouped VL+SL entry stores the same day counts on both lines, so used days
// are summed over entry groups (MAX within a group) instead of over lines -
// that is what prevents double counting. Voided (deleted) entries leave the
// ledger and the balances, so they leave this sum too; `excludeGroupId` leaves
// one entry out when that same entry is being corrected.
async function usedDays(db, personnelId, column, year, { excludeGroupId = null } = {}) {
  if (!DAYS_COLUMNS.has(column)) return 0;
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(days), 0) AS used FROM (
       SELECT l.entry_group_id, MAX(l.${column}) AS days
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ? AND l.period BETWEEN ? AND ?
          AND l.voided_at IS NULL${
            excludeGroupId ? ' AND l.entry_group_id <> ?' : ''
          }
        GROUP BY l.entry_group_id
     ) t`,
    excludeGroupId
      ? [personnelId, `${year}-01`, `${year}-12`, excludeGroupId]
      : [personnelId, `${year}-01`, `${year}-12`]
  );
  return Number(Number(row.used).toFixed(3));
}

// VL and SL are ledger categories: their yearly allowance is the credits
// actually posted for that year, their usage is every deduction recorded
// against that leave type (FL/ML included for VL), and their remaining figure
// is the authoritative ledger balance rather than a subtraction done here.
const LEDGER_CATEGORIES = [
  { code: 'VL', label: 'Vacation Leave (VL)', leaveType: 'VL' },
  { code: 'SL', label: 'Sick Leave (SL)', leaveType: 'SL' },
];

// FL/ML has a tracking allowance but no credits of its own: its usage is
// already inside the Vacation Leave figures, so its remainder must never be
// added to the total a second time.
const FL_ML_CODE = 'FL_ML';

async function ledgerYearTotals(db, personnelId, year) {
  const [rows] = await db.query(
    `SELECT l.leave_type,
            COALESCE(SUM(l.earned), 0) AS earned,
            COALESCE(SUM(l.absence_with_pay), 0) AS used
       FROM employee_leave_ledger l
       JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
      WHERE ela.personnel_id = ? AND l.period BETWEEN ? AND ?
        AND l.voided_at IS NULL
      GROUP BY l.leave_type`,
    [personnelId, `${year}-01`, `${year}-12`]
  );
  const totals = { VL: { earned: 0, used: 0 }, SL: { earned: 0, used: 0 } };
  for (const row of rows) {
    if (!totals[row.leave_type]) continue;
    totals[row.leave_type] = {
      earned: Number(Number(row.earned).toFixed(3)),
      used: Number(Number(row.used).toFixed(3)),
    };
  }
  return totals;
}

// `balances` is the ledger's own summary for the reporting year ({ vl, sl }),
// so the overview shows the same figures as the ledger table and the cards
// instead of running its own balance formula.
async function annualLeaveOverview(db, personnelId, year, { vl = 0, sl = 0 } = {}) {
  const totals = await ledgerYearTotals(db, personnelId, year);
  const balances = { VL: Number(vl) || 0, SL: Number(sl) || 0 };

  const categories = LEDGER_CATEGORIES.map((item) => ({
    code: item.code,
    label: item.label,
    total: totals[item.leaveType].earned,
    used: totals[item.leaveType].used,
    remaining: Number(balances[item.leaveType].toFixed(3)),
  }));

  // A configured row supplies the label and allowance; a missing one still
  // renders with the standard allotment, so the three tracked rows never vanish.
  const configured = await loadEntitlements(db);
  const byCode = new Map(configured.map((item) => [item.code, item]));
  const tracked = TRACKED_CATEGORIES.map((item) => {
    const row = byCode.get(item.code) || null;
    return {
      code: item.code,
      label: row?.label || item.label,
      daysColumn: row?.daysColumn ?? item.daysColumn,
      total: row ? row.total : DEFAULT_ANNUAL_DAYS[item.code] ?? 0,
    };
  });
  // Any additional category configured in Settings is still listed after them.
  const extra = configured
    .filter((row) => !TRACKED_CATEGORIES.some((item) => item.code === row.code))
    .map((row) => ({
      code: row.code,
      label: row.label,
      daysColumn: row.daysColumn,
      total: row.total,
    }));

  for (const item of [...tracked, ...extra]) {
    const used = item.daysColumn
      ? await usedDays(db, personnelId, item.daysColumn, year)
      : 0;
    categories.push({
      code: item.code,
      label: item.label,
      total: Number(item.total.toFixed(3)),
      used,
      remaining: Number((item.total - used).toFixed(3)),
    });
  }

  return {
    year: Number(year),
    categories,
    // FL/ML is left out on purpose: its days are already part of the Vacation
    // Leave usage and balance, so adding its remainder would count it twice.
    totalRemaining: Number(
      categories
        .filter((item) => item.code !== FL_ML_CODE)
        .reduce((sum, item) => sum + item.remaining, 0)
        .toFixed(3)
    ),
  };
}

module.exports = {
  DAYS_COLUMNS,
  MAX_ENTITLEMENT_DAYS,
  DEFAULT_ANNUAL_DAYS,
  TRACKED_CATEGORIES,
  LEDGER_CATEGORIES,
  FL_ML_CODE,
  loadEntitlements,
  usedDays,
  ledgerYearTotals,
  annualLeaveOverview,
};
