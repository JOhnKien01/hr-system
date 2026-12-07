import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  LEAVE_PARTICULARS,
  MONTH_NAMES,
  formatIsoLabel,
  isoDate,
} from "../../utils/leaveParticulars";
import "../../styles/components/LeaveCalendar.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const META_BY_KEY = Object.fromEntries(
  LEAVE_PARTICULARS.map((particular) => [particular.key, particular])
);

// ONE calendar drives every leave particular: the active category decides which
// list a clicked date lands in, and each selected date keeps the color of the
// category that owns it.
export default function LeaveCalendar({
  year,
  month,
  ledgerYear,
  ledgerMonth,
  assignments = {},
  activeKey = null,
  activeLabel = "",
  onToggleDate,
  onPrevMonth,
  onNextMonth,
  canPrevMonth = false,
  canNextMonth = false,
  disabled = false,
}) {
  const ownerByDate = useMemo(() => {
    const map = {};
    Object.entries(assignments || {}).forEach(([key, dates]) => {
      // Keys that are no longer calendar-based (Others) keep their stored
      // entries untouched but are never painted on the calendar.
      if (!META_BY_KEY[key]?.calendar) return;
      (Array.isArray(dates) ? dates : []).forEach((iso) => {
        map[iso] = key;
      });
    });
    return map;
  }, [assignments]);

  const inLedgerMonth = year === ledgerYear && month === ledgerMonth;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let day = 1; day <= lastDay; day += 1) cells.push(day);

  return (
    <section className="leave-calendar" aria-label="Leave date calendar">
      <header className="leave-calendar-head">
        <button
          type="button"
          className="leave-calendar-nav"
          onClick={onPrevMonth}
          disabled={disabled || !canPrevMonth}
          aria-label="Previous month"
        >
          <ChevronLeft size={18} />
        </button>

        <div className="leave-calendar-title">
          <span className="leave-calendar-title-month">
            {MONTH_NAMES[month - 1]} {year}
          </span>
          <span className="leave-calendar-title-sub">
            {inLedgerMonth
              ? "Ledger month"
              : `Ledger month is ${MONTH_NAMES[ledgerMonth - 1]} ${ledgerYear}`}
          </span>
        </div>

        <button
          type="button"
          className="leave-calendar-nav"
          onClick={onNextMonth}
          disabled={disabled || !canNextMonth}
          aria-label="Next month"
        >
          <ChevronRight size={18} />
        </button>
      </header>

      <div className="leave-calendar-weekdays">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className="leave-calendar-grid">
        {cells.map((day, index) => {
          if (day === null) {
            return (
              <span
                key={`blank-${index}`}
                className="leave-calendar-day leave-calendar-day--blank"
              />
            );
          }

          const iso = isoDate(year, month, day);
          const owner = ownerByDate[iso];
          const ownerMeta = owner ? META_BY_KEY[owner] : null;
          const isSelected = Boolean(owner);
          const isActiveOwner = isSelected && owner === activeKey;
          const outOfPeriod = !inLedgerMonth;

          const classes = ["leave-calendar-day"];
          if (isSelected) classes.push("is-selected");
          if (isActiveOwner) classes.push("is-active-owner");
          if (outOfPeriod) classes.push("is-outside");

          return (
            <button
              key={iso}
              type="button"
              className={classes.join(" ")}
              style={
                isSelected ? { "--leave-day-color": ownerMeta.color } : undefined
              }
              onClick={() => onToggleDate?.(iso)}
              disabled={disabled || outOfPeriod}
              aria-pressed={isSelected}
              aria-label={
                isSelected
                  ? `${formatIsoLabel(iso)} — ${ownerMeta.short}`
                  : formatIsoLabel(iso)
              }
              title={
                outOfPeriod
                  ? `Only ${MONTH_NAMES[ledgerMonth - 1]} ${ledgerYear} dates can be selected`
                  : isSelected
                    ? `${ownerMeta.short} · ${formatIsoLabel(iso)}`
                    : `Select ${formatIsoLabel(iso)}`
              }
            >
              <span className="leave-calendar-day-number">{day}</span>
              {isSelected && <span className="leave-calendar-day-dot" />}
            </button>
          );
        })}
      </div>

      <footer className="leave-calendar-legend">
        <span
          className="leave-calendar-legend-dot"
          style={{
            "--leave-day-color": activeKey
              ? META_BY_KEY[activeKey]?.color
              : "var(--text-muted)",
          }}
        />
        <span className="leave-calendar-legend-text">
          {activeKey ? (
            <>
              Selecting dates for <strong>{activeLabel}</strong>
            </>
          ) : (
            "Select a leave particular to start choosing dates"
          )}
        </span>
      </footer>
    </section>
  );
}
