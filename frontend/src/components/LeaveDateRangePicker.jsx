import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { MONTH_NAMES } from "../utils/date";
import { getLeaveAttendance } from "../api/leaveApi";
import { localAttendance } from "../utils/leaveAttendance";
import {
  STANDARD_MONTHLY_CREDIT,
  calendarDaysInRange,
  computeLeaveCredit,
  isoDateParts,
  isoFromParts,
  rangeError,
  rangeLabel,
} from "../utils/leaveCredit";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
// Stable empty list: a fresh [] default would re-trigger the attendance effect
// on every render.
const NO_ROWS = [];

// The grid opens on the ledger month being filed, so the picker never shows an
// unrelated month first. Today is only a fallback view - it is never selected.
function initialView(startDate, monthHint) {
  const start = isoDateParts(startDate);
  if (start) return { year: start.year, month: start.month };
  const hint = String(monthHint || "");
  if (/^\d{4}-\d{2}$/.test(hint)) {
    return { year: Number(hint.slice(0, 4)), month: Number(hint.slice(5, 7)) };
  }
  const today = new Date();
  return { year: today.getFullYear(), month: today.getMonth() + 1 };
}

function monthCells(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push({ day, iso: isoFromParts({ year, month, day }) });
  }
  return cells;
}

function stepMonth(view, direction) {
  const date = new Date(Date.UTC(view.year, view.month - 1 + direction, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

export default function LeaveDateRangePicker({
  employeeId,
  startDate = "",
  endDate = "",
  daysPresent = "",
  attendanceRows = NO_ROWS,
  monthHint = "",
  vlBalanceBefore = 0,
  disabled = false,
  error = "",
  daysPresentInvalid = "",
  onChange,
}) {
  const [open, setOpen] = useState(false);
  // Two views share one popup: the calendar grid and the month/year panel the
  // header opens.
  const [mode, setMode] = useState("days");
  const [view, setView] = useState(() => initialView(startDate, monthHint));
  const [panelYear, setPanelYear] = useState(() => initialView(startDate, monthHint).year);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  // Days present is derived from the server: { daysPresent, verified, notes }.
  const [attendance, setAttendance] = useState(null);
  const [reload, setReload] = useState(0);
  const anchorRef = useRef(null);
  const popupRef = useRef(null);
  const requestRef = useRef(0);
  // False once the server says it has no attendance route, so the picker stops
  // asking and derives the figure from the loaded ledger rows instead.
  const endpointRef = useRef(true);
  // The parent recreates its range handler on every render, so it is held in a
  // ref: it must never re-trigger the attendance request.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  // A saved row reopens with its stored figure: merely opening it must not
  // re-price an existing credit. The first derived value is reported only; a
  // range the user actually changes fills as usual.
  const skipFirstFillRef = useRef(String(daysPresent ?? "").trim() !== "");

  const credit = computeLeaveCredit({
    startDate,
    endDate,
    daysPresent,
    vlBalanceBefore,
  });
  const label = rangeLabel(startDate, endDate);
  const rangeReady = Boolean(
    employeeId && startDate && endDate && !rangeError(startDate, endDate)
  );
  // The fetch is keyed by the period it belongs to, so an older response (or a
  // recalculate) is visibly pending instead of showing a stale figure.
  const requestKey = `${employeeId}|${startDate}|${endDate}|${reload}`;
  const activeAttendance =
    rangeReady && attendance?.key === requestKey ? attendance : null;
  const isLoading = rangeReady && !activeAttendance;

  // Whenever the covered period changes, the days present are recalculated from
  // the employee's recorded leave and pushed into the draft, which re-runs the
  // Table III lookup. A stale response is dropped by the request id.
  useEffect(() => {
    if (!rangeReady) return undefined;
    const request = requestRef.current + 1;
    requestRef.current = request;

    const apply = (result, source) => {
      setAttendance({ key: requestKey, source, ...result });
      if (skipFirstFillRef.current) {
        skipFirstFillRef.current = false;
        return;
      }
      onChangeRef.current?.({
        daysPresent: String(
          result.daysPresent === null ? "" : Number(result.daysPresent).toFixed(2)
        ),
      });
    };

    const fromLoadedRecords = () =>
      apply(localAttendance({ startDate, endDate, rows: attendanceRows }), "records");

    // A backend without the attendance route must not leave the credit
    // uncomputed: the ledger rows the table already loaded describe the same
    // absences.
    if (!endpointRef.current) {
      fromLoadedRecords();
      return () => {
        requestRef.current += 1;
      };
    }

    getLeaveAttendance(employeeId, startDate, endDate)
      .then((result) => {
        if (requestRef.current !== request) return;
        endpointRef.current = true;
        apply(result, "server");
      })
      .catch((failure) => {
        if (requestRef.current !== request) return;
        if (failure?.status === 404) endpointRef.current = false;
        const fallback = localAttendance({
          startDate,
          endDate,
          rows: attendanceRows,
        });
        if (fallback.daysPresent !== null) {
          apply(fallback, "records");
          return;
        }
        setAttendance({
          key: requestKey,
          error: failure?.message || "Could not calculate the days present.",
        });
      });
    return () => {
      // Invalidate the in-flight response; the next period has its own.
      requestRef.current += 1;
    };
  }, [
    employeeId,
    startDate,
    endDate,
    reload,
    rangeReady,
    requestKey,
    attendanceRows,
  ]);

  const close = useCallback(() => setOpen(false), []);

  const openPicker = () => {
    if (disabled) return;
    setView(initialView(startDate, monthHint));
    setMode("days");
    setOpen(true);
  };

  // The header opens the month panel on the year currently in view; picking a
  // month only moves the calendar - the dates already chosen are never cleared.
  const openMonths = () => {
    setPanelYear(view.year);
    setMode("months");
  };

  const showMonth = (month) => {
    setView({ year: panelYear, month });
    setMode("days");
  };

  // The popup is portalled to <body> with a fixed position, so neither the
  // ledger's overflow nor a short viewport can clip it.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const anchor = anchorRef.current;
      const popup = popupRef.current;
      if (!anchor || !popup) return;
      const rect = anchor.getBoundingClientRect();
      const box = popup.getBoundingClientRect();
      const gap = 6;
      const padding = 10;
      const below = window.innerHeight - rect.bottom - gap;
      const above = rect.top - gap;
      const top =
        below >= box.height || below >= above
          ? Math.min(rect.bottom + gap, window.innerHeight - box.height - padding)
          : Math.max(padding, rect.top - box.height - gap);
      const left = Math.min(
        Math.max(padding, rect.left),
        Math.max(padding, window.innerWidth - box.width - padding)
      );
      setPosition({ top: Math.max(padding, top), left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (popupRef.current?.contains(event.target)) return;
      if (anchorRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (iso) => {
    // First click sets the start, second click the end. A click before the
    // current start restarts the range instead of creating an end < start.
    if (!startDate || (startDate && endDate)) {
      onChange?.({ startDate: iso, endDate: "" });
      return;
    }
    if (iso < startDate) {
      onChange?.({ startDate: iso, endDate: "" });
      return;
    }
    onChange?.({ endDate: iso });
  };

  const clear = () => {
    onChange?.({ startDate: "", endDate: "", daysPresent: "" });
    setOpen(false);
  };

  const dayClass = (iso) => {
    const classes = ["leave-range-day"];
    if (startDate && endDate && iso >= startDate && iso <= endDate) {
      classes.push("leave-range-day--in-range");
    }
    if (iso === startDate) classes.push("leave-range-day--start");
    if (iso === endDate) classes.push("leave-range-day--end");
    return classes.join(" ");
  };

  const earnedText =
    credit.vlEarned === null ? "—" : Number(credit.vlEarned).toFixed(3);

  const inlineError = error || credit.periodError || "";
  const attendanceError = activeAttendance?.error || "";

  return (
    <div className="leave-range-field">
      <div className="leave-range-control" ref={anchorRef}>
        <button
          type="button"
          className={`leave-range-trigger${inlineError ? " leave-inline-input--invalid" : ""}`}
          onClick={() => (open ? close() : openPicker())}
          disabled={disabled}
          aria-label="Covered period (start and end date)"
          aria-expanded={open}
          title="Select the covered period for this leave credit"
        >
          <CalendarRange size={13} />
          <span className="leave-range-trigger__text">
            {label || "Select date range"}
          </span>
        </button>
        {(startDate || endDate) && !disabled ? (
          <button
            type="button"
            className="leave-range-clear"
            onClick={clear}
            aria-label="Clear covered period"
            title="Clear covered period"
          >
            <X size={12} />
          </button>
        ) : null}
      </div>

      {/* Compact result line: the computed credit is visible without opening
          the calendar, so the table does not grow. */}
      <div className="leave-range-readout">
        {credit.hasRange && credit.credit !== null
          ? `Earned ${earnedText}`
          : "Set the covered period to calculate the earned credit"}
      </div>
      {inlineError ? <small className="leave-inline-error">{inlineError}</small> : null}

      {open
        ? createPortal(
            <div
              ref={popupRef}
              className="leave-range-popup"
              style={{ top: position.top, left: position.left }}
              role="dialog"
              aria-label="Leave credit computation"
            >
              <div className="leave-range-popup__head">
                <span>Covered Period</span>
                <button
                  type="button"
                  className="leave-range-popup__close"
                  onClick={close}
                  aria-label="Close covered period"
                >
                  <X size={14} />
                </button>
              </div>

              {mode === "months" ? (
                <div className="leave-range-panel">
                  <div className="leave-range-year">
                    <button
                      type="button"
                      className="leave-range-nav__arrow"
                      onClick={() => setPanelYear((year) => year - 1)}
                      aria-label="Previous year"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <strong>{panelYear}</strong>
                    <button
                      type="button"
                      className="leave-range-nav__arrow"
                      onClick={() => setPanelYear((year) => year + 1)}
                      aria-label="Next year"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>

                  <div className="leave-range-month-grid">
                    {MONTH_NAMES.map((name, index) => {
                      const month = index + 1;
                      const active =
                        panelYear === view.year && month === view.month;
                      return (
                        <button
                          key={name}
                          type="button"
                          className={
                            active
                              ? "leave-range-month leave-range-month--active"
                              : "leave-range-month"
                          }
                          onClick={() => showMonth(month)}
                          aria-pressed={active}
                          aria-label={`${name} ${panelYear}`}
                        >
                          {name.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="leave-range-hint">
                    Pick a month to jump to it — the dates you already selected
                    are kept.
                  </div>
                </div>
              ) : (
                <div className="leave-range-panel">
                  <div className="leave-range-nav">
                    <button
                      type="button"
                      className="leave-range-nav__arrow"
                      onClick={() => setView((current) => stepMonth(current, -1))}
                      aria-label="Previous month"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="leave-range-nav__label"
                      onClick={openMonths}
                      aria-label="Choose month and year"
                      aria-haspopup="true"
                      title="Choose month and year"
                    >
                      <span>
                        {MONTH_NAMES[view.month - 1]} {view.year}
                      </span>
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="leave-range-nav__arrow"
                      onClick={() => setView((current) => stepMonth(current, 1))}
                      aria-label="Next month"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>

                  <div className="leave-range-weekdays">
                    {WEEKDAYS.map((day) => (
                      <span key={day}>{day}</span>
                    ))}
                  </div>

                  <div className="leave-range-days">
                    {monthCells(view.year, view.month).map((cell, index) =>
                      cell ? (
                        <button
                          key={cell.iso}
                          type="button"
                          className={dayClass(cell.iso)}
                          onClick={() => pick(cell.iso)}
                          aria-label={cell.iso}
                          aria-pressed={
                            cell.iso === startDate || cell.iso === endDate
                          }
                        >
                          {cell.day}
                        </button>
                      ) : (
                        <span
                          key={`empty-${index}`}
                          className="leave-range-day--empty"
                        />
                      )
                    )}
                  </div>

                  <div className="leave-range-hint">
                    {!startDate
                      ? "Select the start date."
                      : !endDate
                        ? "Select the end date."
                        : `Inclusive range: ${calendarDaysInRange(startDate, endDate)} calendar day(s).`}
                  </div>
                </div>
              )}

              {/* The days present behind the credit are calculated from the
                  employee's recorded leave; only the resulting Earned value is
                  shown here. */}
              <div className="leave-range-summary">
                <div className="leave-range-summary__row">
                  <span>Start Date</span>
                  <b>{rangeLabel(startDate) || "—"}</b>
                </div>
                <div className="leave-range-summary__row">
                  <span>End Date</span>
                  <b>{rangeLabel(endDate) || "—"}</b>
                </div>
                <div className="leave-range-summary__row leave-range-summary__row--total">
                  <span>Earned</span>
                  <span className="leave-range-earned">
                    <b>
                      {isLoading ? (
                        <span className="leave-range-loading">
                          <Loader2 size={11} className="leave-range-spin" />
                          Calculating…
                        </span>
                      ) : (
                        earnedText
                      )}
                    </b>
                    <button
                      type="button"
                      className="leave-range-recalc"
                      onClick={() => setReload((value) => value + 1)}
                      disabled={disabled || isLoading || !rangeReady}
                      aria-label="Recalculate earned credit"
                      title="Recalculate earned credit"
                    >
                      <RefreshCw size={12} />
                    </button>
                  </span>
                </div>
              </div>

              {attendanceError ? (
                <small className="leave-range-status leave-range-status--warn">
                  {`Attendance records are unavailable: ${attendanceError}`}
                </small>
              ) : null}
              {!isLoading && activeAttendance && !attendanceError ? (
                <small
                  className={`leave-range-status${activeAttendance.verified ? "" : " leave-range-status--warn"}`}
                >
                  {activeAttendance.verified
                    ? `${
                        activeAttendance.source === "records"
                          ? "Calculated from the loaded leave records"
                          : "Calculated from the employee's recorded leave"
                      } (${Number(activeAttendance.leaveDays).toFixed(2)} leave day(s) deducted).`
                    : `Cannot yet be verified: ${(activeAttendance.notes || []).join(" ") || "attendance records are unavailable."}`}
                </small>
              ) : null}
              {!isLoading &&
              activeAttendance &&
              activeAttendance.daysPresent !== null &&
              activeAttendance.daysPresent !== undefined &&
              String(daysPresent).trim() !== "" &&
              Math.abs(Number(activeAttendance.daysPresent) - Number(daysPresent)) > 0.001 ? (
                <small className="leave-range-status leave-range-status--warn">
                  {`Recorded attendance now gives ${Number(activeAttendance.daysPresent).toFixed(2)} day(s) present — re-select the period to apply it.`}
                </small>
              ) : null}
              {!employeeId ? (
                <small className="leave-range-status leave-range-status--warn">
                  Days present cannot be calculated without an employee.
                </small>
              ) : null}
              {daysPresentInvalid ? (
                <small className="leave-inline-error">{daysPresentInvalid}</small>
              ) : null}

              <p className="leave-range-note">
                {credit.eligible
                  ? "No Vacation Leave credits left — Table III applies to VL."
                  : `Vacation Leave credits remain — the existing ${STANDARD_MONTHLY_CREDIT.toFixed(3)} monthly credit applies.`}{" "}
                Sick Leave keeps its existing accrual policy.
              </p>

              <div className="leave-range-actions">
                <button type="button" className="leave-range-clear-all" onClick={clear}>
                  Clear
                </button>
                <button type="button" className="leave-range-done" onClick={close}>
                  Done
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
