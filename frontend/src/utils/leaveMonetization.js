// Shared rules for a Monetization ledger row, used by the on-screen leave
// ledger and the Leave Record export so both place its reason the same way.
//
// A monetization works on one leave type: its days sit in that type's
// ABS WITH PAY column and its written reason sits in ABS UND W/O PAY. Above
// 10 days the server requires that reason; it is an explanation of the action,
// so it is shown beside the action's date in Date & Action instead of under a
// column that otherwise holds absence figures.

const safe = (value) => (value === null || value === undefined ? "" : String(value));

export const isMonetization = (record) =>
  safe(record?.particulars).trim().toLowerCase() === "monetization";

export const monetizationTypeOf = (record) => {
  const type = safe(record?.leaveType).trim().toUpperCase();
  if (type === "VL" || type === "SL") return type;
  if (Number(record?.slAbsWithPay) > 0 || Number(record?.slDays) > 0) return "SL";
  return "VL";
};

// Above 10 days the ledger requires a written reason for a monetization.
export const MONETIZATION_REASON_MIN_DAYS = 10;

export const monetizationDaysOf = (record) => {
  const type = monetizationTypeOf(record);
  const value = Number(
    (type === "SL" ? record?.slAbsWithPay : record?.vlAbsWithPay) ??
      record?.absenceWithPay,
  );
  return Number.isFinite(value) ? value : 0;
};

export const monetizationReasonOf = (record) => {
  const type = monetizationTypeOf(record);
  const reason = type === "SL" ? record?.slAbsWithoutPay : record?.vlAbsWithoutPay;
  return safe(reason ?? record?.absenceWithoutPay).trim();
};

// True when the reason belongs in Date & Action rather than ABS UND W/O PAY.
export const monetizationReasonInAction = (record) =>
  isMonetization(record) &&
  monetizationDaysOf(record) > MONETIZATION_REASON_MIN_DAYS &&
  monetizationReasonOf(record).length > 0;
