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

async function loadEntitlements(db) {
  const [rows] = await db.query(
    `SELECT leave_code, label, days_column, annual_days, sort_order, updated_by, updated_at
       FROM leave_type_entitlements
      ORDER BY sort_order, entitlement_id`
  );
  return rows.map((row) => ({
    code: row.leave_code,
    label: row.label,
    daysColumn: DAYS_COLUMNS.has(row.days_column) ? row.days_column : null,
    total: Number(row.annual_days),
    sortOrder: Number(row.sort_order),
    updatedBy: row.updated_by || null,
    updatedAt: row.updated_at || null,
  }));
}

// A grouped VL+SL entry stores the same day counts on both lines, so used days
// are summed over entry groups (MAX within a group) instead of over lines -
// that is what prevents double counting.
async function usedDays(db, personnelId, column, year) {
  if (!DAYS_COLUMNS.has(column)) return 0;
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(days), 0) AS used FROM (
       SELECT l.entry_group_id, MAX(l.${column}) AS days
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ? AND l.period BETWEEN ? AND ?
        GROUP BY l.entry_group_id
     ) t`,
    [personnelId, `${year}-01`, `${year}-12`]
  );
  return Number(Number(row.used).toFixed(3));
}

async function annualLeaveOverview(db, personnelId, year) {
  const entitlements = await loadEntitlements(db);
  const categories = [];
  for (const item of entitlements) {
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
    totalRemaining: Number(
      categories.reduce((sum, item) => sum + item.remaining, 0).toFixed(3)
    ),
  };
}

module.exports = {
  DAYS_COLUMNS,
  MAX_ENTITLEMENT_DAYS,
  loadEntitlements,
  usedDays,
  annualLeaveOverview,
};
