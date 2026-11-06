import { useMemo, useState } from "react";
import { Cake, CalendarX2, ChevronLeft, ChevronRight } from "lucide-react";

import EmptyState from "./EmptyState";
import {
  BIRTHDAY_MONTHS as MONTHS,
  isBirthdayOnDate,
  parseBirthdayDate,
} from "../utils/birthdayDates";

import "../styles/components/BirthdayCalendar.css";

const WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

const todayAt = () => {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
};

export default function BirthdayCalendar({ birthdays = [] }) {
  const today = todayAt();
  const [view, setView] = useState({ year: today.year, month: today.month });
  const [selectedDay, setSelectedDay] = useState(null);

  // All upcoming birthdays from the existing API data.
  const upcoming = useMemo(() => {
    return birthdays
      .map((employee) => ({ employee, bd: parseBirthdayDate(employee.date) }))
      .filter((entry) => entry.bd);
  }, [birthdays]);

  // Employee birthdays that fall in the viewed month (calendar markers).
  const monthItems = useMemo(() => {
    return upcoming
      .filter((entry) => entry.bd.month === view.month)
      .sort((a, b) => a.bd.day - b.bd.day);
  }, [upcoming, view.month]);

  // Birthdays falling on the current local date. Only month + day are
  // compared, so the birth year is irrelevant. Derived from the existing
  // birthday data on every render, so a date change is picked up by the
  // dashboard's refresh without a reload.
  const { month: todayMonth, day: todayDay } = today;
  const todayItems = upcoming
    .filter(({ bd }) => isBirthdayOnDate(bd, { month: todayMonth, day: todayDay }))
    .sort((a, b) =>
      String(a.employee.name).localeCompare(String(b.employee.name)),
    );

  const selectedItems =
    selectedDay === null
      ? null
      : monthItems.filter((entry) => entry.bd.day === selectedDay);

  const shiftMonth = (delta) => {
    setSelectedDay(null);
    setView(({ year, month }) => {
      const next = new Date(year, month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const firstWeekday = new Date(view.year, view.month, 1).getDay();
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(<span key={`pad-${i}`} className="bday-cell bday-cell-blank" />);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dayItems = monthItems.filter((entry) => entry.bd.day === day);
    const isToday =
      view.year === today.year && view.month === today.month && day === today.day;
    // Today's birthdays get a stronger marker than ordinary birthday dates.
    const isBirthdayToday = isToday && dayItems.length > 0;
    const isSelected = selectedDay === day;
    const names = dayItems.map((entry) => entry.employee.name).join("\n");

    cells.push(
      <button
        key={day}
        type="button"
        className={[
          "bday-cell",
          dayItems.length > 0 ? "has-birthday" : "",
          isToday ? "is-today" : "",
          isBirthdayToday ? "has-birthday-today" : "",
          isSelected ? "is-selected" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={() => setSelectedDay(isSelected ? null : day)}
        title={dayItems.length > 0 ? `🎂 ${MONTHS[view.month]} ${day}\n${names}` : undefined}
        aria-label={`${MONTHS[view.month]} ${day}${dayItems.length > 0 ? `, ${names.replace(/\n/g, ", ")}` : ""}`}
      >
        <span className="bday-day-number">{day}</span>
      </button>,
    );
  }

  const monthName = `${MONTHS[view.month]} ${view.year}`;
  const showDayList = selectedItems !== null && selectedItems.length > 0;
  const isCurrentMonth =
    view.year === today.year && view.month === today.month;

  // Default list groups the viewed month: today's and later birthdays come
  // first, nearest first; birthdays that already passed drop below, sorted
  // oldest to most recently passed. Other months stay in calendar order.
  // Day + month only — the birth year is never compared.
  const upcomingSection = isCurrentMonth
    ? monthItems.filter(({ bd }) => bd.day >= today.day)
    : monthItems;
  const celebratedSection = isCurrentMonth
    ? monthItems.filter(({ bd }) => bd.day < today.day)
    : [];

  // A specific day selection still shows everyone on that date, today
  // included, under a single heading.
  const sideHeading = showDayList
    ? `🎂 Birthdays on ${MONTHS[view.month]} ${selectedDay}`
    : "Upcoming Birthdays";

  return (
    <div className="birthday-calendar">
      <div className="bday-main">
        <div className="bday-left">
          <div className="bday-cal">
            <div className="bday-nav">
              <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <h4>{monthName}</h4>
              <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="bday-grid bday-weekdays">
              {WEEKDAYS.map((name) => (
                <span key={name} className="bday-weekday">
                  {name}
                </span>
              ))}
            </div>

            <div className="bday-grid bday-days">{cells}</div>
          </div>
        </div>

        <aside className="bday-side">
          {/* Today's birthdays live above the scrollable list, so they are
              visible without scrolling the panel. */}
          <section className="bday-today" aria-label="Birthdays today">
            <div className="bday-today-head">
              <span className="bday-today-icon" aria-hidden="true">
                <Cake size={15} />
              </span>
              <strong className="bday-today-title">Birthday Today!</strong>
              <span className="bday-today-badge">TODAY</span>
            </div>

            {todayItems.length > 0 ? (
              <div className="bday-today-list">
                {todayItems.map(({ employee, bd }) => (
                  <div className="bday-today-person" key={employee.id}>
                    <strong>{employee.name}</strong>
                    <span>{`${MONTHS[bd.month]} ${bd.day}`}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="bday-today-empty">No birthdays today.</p>
            )}
          </section>

          <div className="bday-side-scroll">
            {selectedDay === null ? (
              <>
                <h5 className="bday-side-h5 bday-side-h5--upcoming">
                  <span>Upcoming Birthdays</span>
                  <span className="bday-count">{upcomingSection.length}</span>
                </h5>
                {upcomingSection.length > 0 ? (
                  <ul>
                    {upcomingSection.map(({ employee, bd }) => (
                      <li key={employee.id}>
                        <span className="bday-cake" aria-hidden="true">🎂</span>
                        <div className="bday-li-info">
                          <strong>{employee.name}</strong>
                          <span>{`${MONTHS[bd.month]} ${bd.day}`}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={CalendarX2}
                    title="No upcoming birthdays."
                    compact
                  />
                )}

                {celebratedSection.length > 0 && (
                  <>
                    <h5 className="bday-side-h5 bday-side-h5--passed">
                      <span>Already Celebrated Birthdays</span>
                      <span className="bday-count">{celebratedSection.length}</span>
                    </h5>
                    <ul>
                      {celebratedSection.map(({ employee, bd }) => (
                        <li key={employee.id}>
                          <span className="bday-cake" aria-hidden="true">🎂</span>
                          <div className="bday-li-info">
                            <strong>{employee.name}</strong>
                            <span>{`${MONTHS[bd.month]} ${bd.day}`}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            ) : (
              <>
                <h5 className="bday-side-h5">{sideHeading}</h5>
                {showDayList ? (
                  <ul>
                    {selectedItems.map(({ employee, bd }) => (
                      <li key={employee.id}>
                        <span className="bday-cake" aria-hidden="true">🎂</span>
                        <div className="bday-li-info">
                          <strong>{employee.name}</strong>
                          <span>{employee.position}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={CalendarX2}
                    title="No birthdays on this date."
                    compact
                  />
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
