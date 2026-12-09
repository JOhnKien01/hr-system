// Retirement monitoring's rows, computed from each employee's date of birth
// against today — nothing about age, category or milestone is stored.
//
// Shared by the dashboard's Retirement Monitoring card and the dashboard PDF
// report, so the exported list can never disagree with the one on screen.
//   60–64 → Optional Retirement
//   65+   → Mandatory Retirement
// Invalid or missing birth dates are ignored; the backend already leaves them
// out of the payload.

export const RETIREMENT_CATEGORY_COLORS = {
  Optional: "#f59e0b",
  Mandatory: "#ef4444",
};

// Manual "YYYY-MM-DD" parse — avoids the UTC shift a plain
// new Date("YYYY-MM-DD") string parse can introduce.
export function parseDob(dateString) {
  const [year, month, day] = String(dateString || "").split("-").map(Number);
  if (!year || !month || !day) return null;
  const dob = new Date(year, month - 1, day);
  return Number.isNaN(dob.getTime()) ? null : dob;
}

export function ageOn(dob, today) {
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age;
}

export function milestoneDate(dob, targetAge) {
  return new Date(dob.getFullYear() + targetAge, dob.getMonth(), dob.getDate());
}

export function formatLongDate(date) {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * The monitoring rows for `employees`, oldest milestone first.
 *
 * Each row carries what both the card and the report print:
 *   { employeeId, employmentType, fullName, age, category, dobLabel,
 *     milestone, milestoneReached }
 */
// The calendar year a person turns 65 — the milestone the monitoring list is
// keyed on. Accepts a retirement row, a date of birth string, or a Date.
export function retirementYear(rowOrDob) {
  if (rowOrDob && rowOrDob.milestone instanceof Date) {
    return rowOrDob.milestone.getFullYear();
  }
  const dob =
    rowOrDob instanceof Date
      ? rowOrDob
      : parseDob(
          typeof rowOrDob === "string"
            ? rowOrDob
            : rowOrDob?.date_of_birth || rowOrDob?.dob,
        );
  return dob ? dob.getFullYear() + 65 : null;
}

export const getRetirementYear = retirementYear;
export const turning65Year = retirementYear;

// Normalize the (employees, today, options) call shapes the card and any
// caller may use: `buildRetirementRows(list, today)`,
// `buildRetirementRows(list, { today, year })` or
// `buildRetirementRows(list, today, { year })` / `(..., today, year)`.
function normalizeBuildArgs(second, third) {
  let today = second instanceof Date ? second : new Date();
  let options = {};
  if (second && typeof second === "object" && !(second instanceof Date)) {
    options = { ...second };
    if (options.today) today = options.today instanceof Date ? options.today : new Date(options.today);
  }
  if (third && typeof third === "object") options = { ...options, ...third };
  else if (typeof third === "number" || typeof third === "string") options.year = third;
  return { today, year: options.year ?? null };
}

// The date the selected year is evaluated against: the end of that year, so an
// employee's age reflects whether they will be eligible during that year.
function asOfDate(year, today) {
  if (year == null || year === "") return today;
  return new Date(Number(year), 11, 31);
}

export function buildRetirementRows(employees = [], second = new Date(), third) {
  const { today, year } = normalizeBuildArgs(second, third);
  const asOf = asOfDate(year, today);

  return (employees || [])
    .map((employee) => {
      const dob = parseDob(employee.date_of_birth);
      if (!dob) return null;

      const age = ageOn(dob, asOf);
      if (age < 60) return null;

      const category = age >= 65 ? "Mandatory" : "Optional";
      // Next age milestone is always 65: Optional employees see the date they
      // will reach it, Mandatory employees the date they did.
      const milestone = milestoneDate(dob, 65);

      return {
        employeeId: employee.employee_id,
        employmentType: employee.employment_type,
        fullName: employee.full_name,
        age,
        category,
        dobLabel: formatLongDate(dob),
        milestone,
        milestoneReached: milestone <= asOf,
      };
    })
    .filter(Boolean);
}
