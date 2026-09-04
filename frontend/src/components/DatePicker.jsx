import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronUp, ChevronDown, CalendarDays } from "lucide-react";
import "../styles/components/DatePicker.css";

const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

const YEAR_MIN = 1950;
const YEAR_MAX = new Date().getFullYear() + 74;

const YEARS = Array.from(
    { length: YEAR_MAX - YEAR_MIN + 1 },
    (_, index) => YEAR_MIN + index
);

// Minimum time between wheel-triggered steps
const WHEEL_COOLDOWN_MS = 110;


/* =========================================================
   DATE FORMATTING
========================================================= */

function formatDate(date) {
    if (!date) return "";

    return date.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
    });
}

// DB-friendly YYYY-MM-DD, used as the value sent to onChange
function isoDate(date) {
    if (!date) return "";

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


/* =========================================================
   DATE PARSING
========================================================= */

function parseDate(value) {
    if (!value || typeof value !== "string") {
        return null;
    }

    const trimmed = value.trim();

    if (!trimmed) {
        return null;
    }

    let parsed = null;

    /*
     * MM/DD/YYYY
     * MM-DD-YYYY
     */
    const numericMatch = trimmed.match(
        /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/
    );

    if (numericMatch) {
        const month = Number(numericMatch[1]);
        const day = Number(numericMatch[2]);
        const year = Number(numericMatch[3]);

        if (
            month >= 1 &&
            month <= 12 &&
            day >= 1 &&
            day <= daysInMonth(year, month - 1)
        ) {
            parsed = new Date(year, month - 1, day);
        }
    }

    /*
     * Otherwise allow normal JavaScript date strings,
     * including:
     *
     * August 27, 2026
     * Aug 27, 2026
     */
    if (!parsed) {
        const candidate = new Date(trimmed);

        if (!Number.isNaN(candidate.getTime())) {
            parsed = candidate;
        }
    }

    if (!parsed) {
        return null;
    }

    return parsed;
}


/* =========================================================
   DAYS IN MONTH
========================================================= */

function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
}


/* =========================================================
   COMPONENT
========================================================= */

export default function DatePicker({
    name,
    value,
    onChange,
    placeholder = "Select date",
}) {
    const initialDate = parseDate(value);

    // Emits an event-shaped value (like a native <input>-style change)
    // so consumers that call onChange={handleChange} and read
    // e.target.name / e.target.value work unchanged. The payload uses a
    // DB-friendly YYYY-MM-DD date.
    const emitChange = (date) => {
        onChange?.({
            target: { name, value: isoDate(date) },
        });
    };

    const [isOpen, setIsOpen] = useState(false);

    const [selectedDate, setSelectedDate] = useState(
        initialDate || new Date()
    );

    const [inputValue, setInputValue] = useState(
        initialDate ? formatDate(initialDate) : ""
    );

    /*
     * Separate editable value for the large date
     * inside the picker header.
     *
     * This allows the user to type a partial date
     * without the input being immediately reformatted.
     */
    const [headerDateValue, setHeaderDateValue] = useState(
        initialDate ? formatDate(initialDate) : formatDate(new Date())
    );

    const pickerRef = useRef(null);
    const headerDateInputRef = useRef(null);

    // Roller elements -- wheel listeners are attached to
    // these natively (see effect below), not via JSX
    // onWheel, so that preventDefault() actually works.
    const monthRollerRef = useRef(null);
    const dayRollerRef = useRef(null);
    const yearRollerRef = useRef(null);

    // Wheel cooldown timestamps
    const lastMonthWheel = useRef(0);
    const lastDayWheel = useRef(0);
    const lastYearWheel = useRef(0);

    const selectedMonth = selectedDate.getMonth();
    const selectedDay = selectedDate.getDate();
    const selectedYear = selectedDate.getFullYear();

    const maxDay = useMemo(
        () => daysInMonth(selectedYear, selectedMonth),
        [selectedYear, selectedMonth]
    );


    /* =========================================================
       SYNC WITH PARENT VALUE
    ========================================================= */

    useEffect(() => {
        const newDate = parseDate(value);

        if (newDate) {
            setSelectedDate(newDate);
            setInputValue(formatDate(newDate));
            setHeaderDateValue(formatDate(newDate));
        }
    }, [value]);



    /* =========================================================
       UPDATE DATE
    ========================================================= */

    const updateDate = (month, day, year) => {
        const safeMaxDay = daysInMonth(year, month);
        const safeDay = Math.min(day, safeMaxDay);

        const newDate = new Date(year, month, safeDay);

        setSelectedDate(newDate);

        setInputValue(formatDate(newDate));

        setHeaderDateValue(formatDate(newDate));

        emitChange(newDate);
    };


    /* =========================================================
       MAIN INPUT CHANGE
    ========================================================= */

    const handleInputChange = (event) => {
        const value = event.target.value;

        setInputValue(value);

        const parsed = parseDate(value);

        if (parsed) {
            setSelectedDate(parsed);
            setHeaderDateValue(formatDate(parsed));

            emitChange(parsed);
        }
    };


    /* =========================================================
       HEADER DATE INPUT CHANGE
    ========================================================= */

    const handleHeaderDateChange = (event) => {
        setHeaderDateValue(event.target.value);
    };


    /* =========================================================
       APPLY HEADER DATE
    ========================================================= */

    const applyHeaderDate = () => {
        const parsed = parseDate(headerDateValue);

        if (!parsed) {
            // Restore the previous valid date
            setHeaderDateValue(formatDate(selectedDate));
            return;
        }

        setSelectedDate(parsed);

        setInputValue(formatDate(parsed));

        setHeaderDateValue(formatDate(parsed));

        emitChange(parsed);
    };


    /* =========================================================
       HEADER DATE KEYBOARD HANDLING
    ========================================================= */

    const handleHeaderDateKeyDown = (event) => {
        if (event.key === "Enter") {
            event.preventDefault();

            applyHeaderDate();

            event.currentTarget.blur();
        }

        if (event.key === "Escape") {
            event.preventDefault();

            setHeaderDateValue(formatDate(selectedDate));

            event.currentTarget.blur();
        }
    };


    /* =========================================================
       HEADER DATE BLUR
    ========================================================= */

    const handleHeaderDateBlur = () => {
        applyHeaderDate();
    };


    /* =========================================================
       MOVE MONTH
    ========================================================= */

    const moveMonth = (direction) => {
        const newDate = new Date(selectedDate);

        newDate.setMonth(
            newDate.getMonth() + direction
        );

        /*
         * JavaScript can jump months when the current
         * day does not exist in the target month.
         *
         * Example:
         * January 31 -> February
         *
         * So we clamp the day to the target month's
         * maximum number of days.
         */
        const targetMonth = newDate.getMonth();
        const targetYear = newDate.getFullYear();

        const maxTargetDay = daysInMonth(
            targetYear,
            targetMonth
        );

        const safeDay = Math.min(
            selectedDay,
            maxTargetDay
        );

        const finalDate = new Date(
            targetYear,
            targetMonth,
            safeDay
        );

        setSelectedDate(finalDate);
        setInputValue(formatDate(finalDate));
        setHeaderDateValue(formatDate(finalDate));

        emitChange(finalDate);
    };

    /* =========================================================
       MOVE DAY
    ========================================================= */

    const moveDay = (direction) => {
        const newDate = new Date(selectedDate);

        /*
         * Using setDate() allows the day roller to naturally
         * move between months and years.
         *
         * Example:
         *
         * January 31
         *     ↓
         * February 1
         *
         * February 1
         *     ↑
         * January 31
         */

        newDate.setDate(
            newDate.getDate() + direction
        );

        const year = newDate.getFullYear();

        /*
         * Prevent the date from going outside
         * the available year range.
         */
        if (
            year < YEARS[0] ||
            year > YEARS[YEARS.length - 1]
        ) {
            return;
        }

        setSelectedDate(newDate);
        setInputValue(formatDate(newDate));
        setHeaderDateValue(formatDate(newDate));

        emitChange(newDate);
    };

    /* =========================================================
       MOVE YEAR
    ========================================================= */

    const moveYear = (direction) => {
        const targetYear =
            selectedYear + direction;

        if (
            targetYear < YEARS[0] ||
            targetYear > YEARS[YEARS.length - 1]
        ) {
            return;
        }

        const maxTargetDay = daysInMonth(
            targetYear,
            selectedMonth
        );

        const safeDay = Math.min(
            selectedDay,
            maxTargetDay
        );

        const newDate = new Date(
            targetYear,
            selectedMonth,
            safeDay
        );

        setSelectedDate(newDate);
        setInputValue(formatDate(newDate));
        setHeaderDateValue(formatDate(newDate));

        emitChange(newDate);
    };

    /* =========================================================
       TODAY
    ========================================================= */

    const handleToday = () => {
        const today = new Date();

        setSelectedDate(today);

        setInputValue(formatDate(today));

        setHeaderDateValue(formatDate(today));

        emitChange(today);
    };

    const handleDone = () => {
        setInputValue(formatDate(selectedDate));
        setHeaderDateValue(formatDate(selectedDate));
        emitChange(selectedDate);
        setIsOpen(false);
    };

    /*
     * "Latest ref" pattern: moveMonth/moveDay/moveYear are
     * plain consts recreated every render, so a wheel
     * listener attached once (see effect below) would
     * otherwise capture a stale copy that still points at
     * an old selectedDate. Updating these refs on every
     * render -- without needing an effect -- keeps the
     * listener always calling the current version.
     */
    const moveMonthRef = useRef(moveMonth);
    moveMonthRef.current = moveMonth;

    const moveDayRef = useRef(moveDay);
    moveDayRef.current = moveDay;

    const moveYearRef = useRef(moveYear);
    moveYearRef.current = moveYear;

    /* =========================================================
       ROLLER WHEEL (native listeners)

       Attached with addEventListener + { passive: false }
       instead of React's onWheel. React's synthetic wheel
       handler is registered as a passive listener, which
       means calling event.preventDefault() inside a JSX
       onWheel prop silently does nothing -- the page/modal
       still scrolls underneath even while the roller value
       also changes. A native, non-passive listener is the
       only way to actually block that.
    ========================================================= */

    useEffect(() => {
        if (!isOpen) return;

        const attach = (rollerRef, lastFireRef, moveRef) => {
            const el = rollerRef.current;

            if (!el) return () => {};

            const handleWheel = (event) => {
                event.preventDefault();
                event.stopPropagation();

                const now = performance.now();

                if (now - lastFireRef.current < WHEEL_COOLDOWN_MS) {
                    return;
                }

                lastFireRef.current = now;

                if (event.deltaY < 0) {
                    moveRef.current(-1);
                } else if (event.deltaY > 0) {
                    moveRef.current(1);
                }
            };

            el.addEventListener("wheel", handleWheel, { passive: false });

            return () => el.removeEventListener("wheel", handleWheel);
        };

        const cleanups = [
            attach(monthRollerRef, lastMonthWheel, moveMonthRef),
            attach(dayRollerRef, lastDayWheel, moveDayRef),
            attach(yearRollerRef, lastYearWheel, moveYearRef),
        ];

        return () => cleanups.forEach((cleanup) => cleanup());
    }, [isOpen]);

    /* =========================================================
       SCROLL THE PICKER FULLY INTO VIEW WHEN IT OPENS

       Since the form scroll is locked while the picker is
       open (see the effect below), the picker needs to be
       fully visible the moment it appears -- otherwise
       there'd be no way to reach the clipped part. This
       measures the popup against the visible area of the
       surrounding .contract-service-form and nudges the
       form's scroll position just enough to fit the whole
       popup, before the lock takes effect.
    ========================================================= */

    useLayoutEffect(() => {
        if (!isOpen) return;

        const popup = pickerRef.current;

        if (!popup) return;

        const formBody = popup.closest(".contract-service-form");

        if (!formBody) {
            popup.scrollIntoView({ behavior: "smooth", block: "nearest" });
            return;
        }

        const formRect = formBody.getBoundingClientRect();
        const popupRect = popup.getBoundingClientRect();

        const PADDING = 16;

        const overflowBottom = popupRect.bottom - formRect.bottom;
        const overflowTop = formRect.top - popupRect.top;

        if (overflowBottom > 0) {
            formBody.scrollBy({
                top: overflowBottom + PADDING,
                behavior: "smooth",
            });
        } else if (overflowTop > 0) {
            formBody.scrollBy({
                top: -(overflowTop + PADDING),
                behavior: "smooth",
            });
        }
    }, [isOpen]);

    /* =========================================================
       LOCK BACKGROUND SCROLL WHILE PICKER IS OPEN

       Blocks wheel scrolling anywhere inside the popup that
       isn't a roller (so the header/gaps don't leak scroll
       to the modal), AND locks the surrounding
       .contract-service-form modal entirely so it can't
       scroll away while you're picking a date. Both unlock
       automatically the moment the picker closes (Cancel,
       Done, or isOpen otherwise becoming false).
    ========================================================= */

    useEffect(() => {
        if (!isOpen) return;

        const isInsideRoller = (target) =>
            Boolean(target?.closest?.(".date-picker-roller"));

        const blockScroll = (event) => {
            if (isInsideRoller(event.target)) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
        };

        const popup = pickerRef.current;
        const formBody = popup?.closest(".contract-service-form");

        popup?.addEventListener("wheel", blockScroll, { passive: false });
        formBody?.addEventListener("wheel", blockScroll, { passive: false });

        return () => {
            popup?.removeEventListener("wheel", blockScroll);
            formBody?.removeEventListener("wheel", blockScroll);
        };
    }, [isOpen]);


    /* =========================================================
       ROLLER WINDOWS
    ========================================================= */

    const monthWindow = [
        (selectedMonth + 11) % 12,
        selectedMonth,
        (selectedMonth + 1) % 12,
    ];

    const dayWindow = [
        selectedDay - 1 < 1
            ? maxDay
            : selectedDay - 1,

        selectedDay,

        selectedDay + 1 > maxDay
            ? 1
            : selectedDay + 1,
    ];

    const selectedYearIndex =
        YEARS.indexOf(selectedYear);

    const yearWindow = [
        YEARS[
            Math.max(
                selectedYearIndex - 1,
                0
            )
        ],

        selectedYear,

        YEARS[
            Math.min(
                selectedYearIndex + 1,
                YEARS.length - 1
            )
        ],
    ];


    /* =========================================================
       RENDER
    ========================================================= */

    return (
        <div className="date-picker-field">

            {/* =================================================
                MAIN INPUT
            ================================================= */}

            <div className="date-picker-input-wrapper">

                <input
                    type="text"
                    value={inputValue}
                    placeholder={placeholder}
                    onChange={handleInputChange}
                    onFocus={() => setIsOpen(true)}
                    className="date-picker-input"
                />

                <button
                    type="button"
                    className="date-picker-icon"
                    onClick={() =>
                        setIsOpen(
                            (previous) =>
                                !previous
                        )
                    }
                    aria-label="Open date picker"
                >
                    <CalendarDays size={18} />
                </button>

            </div>


            {/* =================================================
                PICKER
            ================================================= */}

            {isOpen && (
                <div
                    ref={pickerRef}
                    className="date-picker-popup"
                >

                    {/* =========================================
                        HEADER
                    ========================================= */}

                    <div className="date-picker-header">

                        <div>

                            <span className="date-picker-header-label">
                                SELECT DATE
                            </span>

                            <input
                                ref={headerDateInputRef}
                                type="text"
                                value={headerDateValue}
                                onChange={handleHeaderDateChange}
                                onBlur={handleHeaderDateBlur}
                                onKeyDown={handleHeaderDateKeyDown}
                                className="date-picker-header-input"
                                aria-label="Selected date"
                                spellCheck="false"
                            />

                        </div>


                        {/* TODAY */}

                        <button
                            type="button"
                            className="date-picker-today"
                            onClick={handleToday}
                        >
                            Today
                        </button>

                    </div>


                    {/* =========================================
                        COLUMN LABELS
                    ========================================= */}

                    <div className="date-picker-column-labels">

                        <span>MONTH</span>
                        <span>DAY</span>
                        <span>YEAR</span>

                    </div>


                    {/* =========================================
                        DATE COLUMNS
                    ========================================= */}

                    <div className="date-picker-columns">

                        {/* =====================================
                            MONTH
                        ===================================== */}

                        <div className="date-picker-column">

                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveMonth(-1)
                                }
                            >
                                <ChevronUp size={17} />
                            </button>


                            <div
                                ref={monthRollerRef}
                                className="date-picker-roller"
                            >

                                <div className="date-picker-center-highlight" />

                                {monthWindow.map(
                                    (month, index) => (
                                        <button
                                            type="button"
                                            key={`month-${index}`}
                                            className={
                                                index === 1
                                                    ? "selected"
                                                    : undefined
                                            }
                                            onClick={() =>
                                                moveMonth(
                                                    index - 1
                                                )
                                            }
                                        >
                                            {MONTHS[month]}
                                        </button>
                                    )
                                )}

                            </div>


                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveMonth(1)
                                }
                            >
                                <ChevronDown size={17} />
                            </button>

                        </div>


                        {/* =====================================
                            DAY
                        ===================================== */}

                        <div className="date-picker-column">

                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveDay(-1)
                                }
                            >
                                <ChevronUp size={17} />
                            </button>


                            <div
                                ref={dayRollerRef}
                                className="date-picker-roller"
                            >

                                <div className="date-picker-center-highlight" />

                                {dayWindow.map(
                                    (day, index) => (
                                        <button
                                            type="button"
                                            key={`day-${index}`}
                                            className={
                                                index === 1
                                                    ? "selected"
                                                    : undefined
                                            }
                                            onClick={() =>
                                                moveDay(
                                                    index - 1
                                                )
                                            }
                                        >
                                            {String(day).padStart(
                                                2,
                                                "0"
                                            )}
                                        </button>
                                    )
                                )}

                            </div>


                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveDay(1)
                                }
                            >
                                <ChevronDown size={17} />
                            </button>

                        </div>


                        {/* =====================================
                            YEAR
                        ===================================== */}

                        <div className="date-picker-column">

                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveYear(-1)
                                }
                            >
                                <ChevronUp size={17} />
                            </button>


                            <div
                                ref={yearRollerRef}
                                className="date-picker-roller"
                            >

                                <div className="date-picker-center-highlight" />

                                {yearWindow.map(
                                    (year, index) => (
                                        <button
                                            type="button"
                                            key={`year-${index}`}
                                            className={
                                                index === 1
                                                    ? "selected"
                                                    : undefined
                                            }
                                            onClick={() =>
                                                moveYear(
                                                    index - 1
                                                )
                                            }
                                        >
                                            {year}
                                        </button>
                                    )
                                )}

                            </div>


                            <button
                                type="button"
                                className="date-picker-arrow"
                                onClick={() =>
                                    moveYear(1)
                                }
                            >
                                <ChevronDown size={17} />
                            </button>

                        </div>

                    </div>


                    {/* =========================================
                        ACTIONS
                    ========================================= */}

                    <div className="date-picker-actions">

                        <button
                            type="button"
                            className="date-picker-cancel"
                            onClick={() =>
                                setIsOpen(false)
                            }
                        >
                            Cancel
                        </button>


                        <button
                            type="button"
                            className="date-picker-done"
                            onClick={handleDone}
                        >
                            Done
                        </button>

                    </div>

                </div>
            )}

        </div>
    );
}