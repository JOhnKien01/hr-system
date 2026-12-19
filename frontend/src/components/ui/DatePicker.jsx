import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronUp, ChevronDown, CalendarDays, AlertCircle, X } from "lucide-react";
import { createPortal } from "react-dom";
import { lightSurfaceClass } from "../../utils/lightSurface";
import "../../styles/components/DatePicker.css";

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
let activeDatePickerId = null;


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
        /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/
    );

    if (numericMatch) {
        const month = Number(numericMatch[1]);
        const day = Number(numericMatch[2]);
        let year = Number(numericMatch[3]);
        if (year < 100) year = year < 50 ? 2000 + year : 1900 + year;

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
     * YYYY-MM-DD (date-only) or an ISO timestamp â€” take the calendar date
     * exactly as stored. Parsing "1990-03-04" with new Date() treats it as
     * UTC midnight, which renders as March 3 in timezones west of UTC and
     * would save the wrong day.
     */
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);

    if (!parsed && isoMatch) {
        const year = Number(isoMatch[1]);
        const month = Number(isoMatch[2]);
        const day = Number(isoMatch[3]);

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
    if (!parsed && /\b\d{4}\b/.test(trimmed)) {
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
    label,
    name,
    value,
    onChange,
    placeholder = " ",
    defaultDate = new Date(),
    error,
    required,
    forceBelow = false,
    // Opt-in: lets the field stay (or become) empty. Without it the picker
    // auto-fills the default date the moment it is opened, so a blank value
    // (e.g. "Present" for an open service record) is unreachable.
    allowClear = false,
    // Date of Birth fields swap the trailing calendar for a clear icon once
    // a value is present. Other date pickers keep their existing icons.
    showClearIcon = false,
    showErrorTooltip = true,
}) {
    const inputId = useId();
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

    // The popup is portalled to <body>, so it cannot inherit the Light Mode
    // scope of the Add form that opened it by ancestry. The class is read
    // from the input's own ancestors when the picker opens.
    const [popupSurfaceClass, setPopupSurfaceClass] = useState("");

    const [selectedDate, setSelectedDate] = useState(
        initialDate || (allowClear ? null : defaultDate)
    );

    const [inputValue, setInputValue] = useState(
        initialDate ? formatDate(initialDate) : ""
    );

const handleSelectDefault = () => {
    const date = selectedDate ?? defaultDate;
    userClearedDateRef.current = false;
    setSelectedDate(date);
    setInputValue(formatDate(date));
    setHeaderDateValue(formatDate(date));
    emitChange(date);
};

    /*
     * Separate editable value for the large date
     * inside the picker header.
     *
     * This allows the user to type a partial date
     * without the input being immediately reformatted.
     */
    const [headerDateValue, setHeaderDateValue] = useState(
        initialDate
            ? formatDate(initialDate)
            : allowClear
                ? ""
                : formatDate(defaultDate)
    );

    const pickerRef = useRef(null);
    const inputWrapperRef = useRef(null);
    const headerDateInputRef = useRef(null);
    const userClearedDateRef = useRef(false);
    const pickerStartDateRef = useRef(
        initialDate || (allowClear ? null : defaultDate)
    );
    const [popupPosition, setPopupPosition] = useState({
        top: 0,
        left: 0,
    });

    const openPicker = () => {
        if (
            activeDatePickerId &&
            activeDatePickerId !== inputId
        ) {
            return false;
        }

        pickerStartDateRef.current =
            parseDate(value) ||
            (allowClear || userClearedDateRef.current ? null : defaultDate);
        activeDatePickerId = inputId;
        setPopupSurfaceClass(lightSurfaceClass(inputWrapperRef.current));
        setIsOpen(true);
        return true;
    };

    const closePicker = () => {
        if (activeDatePickerId === inputId) {
            activeDatePickerId = null;
        }

        setIsOpen(false);
    };

useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event) => {
        const target = event.target;

        const clickedInput =
            inputWrapperRef.current?.contains(target);

        const clickedPopup =
            pickerRef.current?.contains(target);

        if (!clickedInput && !clickedPopup) {
            if (activeDatePickerId === inputId) {
                activeDatePickerId = null;
            }

            setIsOpen(false);
        }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
        document.removeEventListener("mousedown", handleOutsideClick);
    };
}, [isOpen, inputId]);

    useEffect(() => () => {
        if (activeDatePickerId === inputId) {
            activeDatePickerId = null;
        }
    }, [inputId]);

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

    const displayDate = selectedDate ?? defaultDate;
    const selectedMonth = displayDate.getMonth();
    const selectedDay = displayDate.getDate();
    const selectedYear = displayDate.getFullYear();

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
            userClearedDateRef.current = false;
            setSelectedDate(newDate);
            setInputValue(formatDate(newDate));
            setHeaderDateValue(formatDate(newDate));
        } else {
            setSelectedDate(
                allowClear || userClearedDateRef.current ? null : defaultDate
            );
            setInputValue("");
            setHeaderDateValue(
                allowClear || userClearedDateRef.current
                    ? ""
                    : formatDate(defaultDate)
            );
        }
    }, [value, allowClear]);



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

    const clearDate = () => {
        userClearedDateRef.current = true;
        setSelectedDate(null);
        setInputValue("");
        setHeaderDateValue("");
        emitChange(null);
    };

    const handleInputChange = (event) => {
        const value = event.target.value;

        setInputValue(value);

        // Clearing the text emits an empty payload so the parent really
        // stores a blank value (instead of silently keeping the old date).
        if (allowClear && !value.trim()) {
            clearDate();
            return;
        }

        const parsed = parseDate(value);

        if (parsed) {
            userClearedDateRef.current = false;
            setSelectedDate(parsed);
            setHeaderDateValue(formatDate(parsed));

            emitChange(parsed);
        } else {
            setSelectedDate(null);
            setHeaderDateValue("");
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
            if (allowClear && !headerDateValue.trim()) {
                clearDate();
                return;
            }

            // Restore the previous valid date
            setHeaderDateValue(formatDate(selectedDate ?? defaultDate));
            return;
        }

        userClearedDateRef.current = false;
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

            setHeaderDateValue(
                selectedDate
                    ? formatDate(selectedDate)
                    : allowClear
                        ? ""
                        : formatDate(defaultDate)
            );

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
        const newDate = new Date(displayDate);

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

        userClearedDateRef.current = false;
        setSelectedDate(finalDate);
        setInputValue(formatDate(finalDate));
        setHeaderDateValue(formatDate(finalDate));

        emitChange(finalDate);
    };

    /* =========================================================
       MOVE DAY
    ========================================================= */

    const moveDay = (direction) => {
        const newDate = new Date(displayDate);

        /*
         * Using setDate() allows the day roller to naturally
         * move between months and years.
         *
         * Example:
         *
         * January 31
         *     â†“
         * February 1
         *
         * February 1
         *     â†‘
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

        userClearedDateRef.current = false;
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

        userClearedDateRef.current = false;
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

        userClearedDateRef.current = false;
        setSelectedDate(today);

        setInputValue(formatDate(today));

        setHeaderDateValue(formatDate(today));

        emitChange(today);

        closePicker();
    };

    const handleDone = () => {
        const formattedDate = selectedDate ? formatDate(selectedDate) : "";
        userClearedDateRef.current = !selectedDate;
        setInputValue(formattedDate);
        setHeaderDateValue(formattedDate);
        emitChange(selectedDate);
        closePicker();
    };

    const handleCancel = () => {
        const restoredDate = pickerStartDateRef.current;
        const formattedDate = restoredDate ? formatDate(restoredDate) : "";
        userClearedDateRef.current = !restoredDate;
        setSelectedDate(restoredDate);
        setInputValue(formattedDate);
        setHeaderDateValue(
            formattedDate || (allowClear ? "" : formatDate(defaultDate))
        );
        emitChange(restoredDate);
        closePicker();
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

    useLayoutEffect(() => {
        if (!isOpen) return undefined;

        const positionPopup = () => {
            const anchor = inputWrapperRef.current;
            const popup = pickerRef.current;

            if (!anchor || !popup) return;

            const anchorRect = anchor.getBoundingClientRect();
            const popupRect = popup.getBoundingClientRect();
            const viewportPadding = 12;
            // Gap kept by the position itself (not CSS margin, which would
            // shift an above-opening popup down over its own input).
            const gap = 8;
            const spaceBelow =
                window.innerHeight - anchorRect.bottom - gap - viewportPadding;
            const spaceAbove = anchorRect.top - gap - viewportPadding;

            // Open below when it fits, then above when it fits, otherwise on
            // the side with more space. The popup never covers its input on
            // the chosen side.
            let openAbove;
            if (forceBelow) {
                openAbove = false;
            } else if (spaceBelow >= popupRect.height) {
                openAbove = false;
            } else if (spaceAbove >= popupRect.height) {
                openAbove = true;
            } else {
                openAbove = spaceAbove > spaceBelow;
            }

            const top = openAbove
                ? Math.max(viewportPadding, anchorRect.top - popupRect.height - gap)
                : Math.min(
                    anchorRect.bottom + gap,
                    Math.max(
                        viewportPadding,
                        window.innerHeight - popupRect.height - viewportPadding,
                    ),
                );
            const left = Math.min(
                Math.max(viewportPadding, anchorRect.left),
                Math.max(viewportPadding, window.innerWidth - popupRect.width - viewportPadding),
            );

            setPopupPosition({ top, left });
        };

        positionPopup();
        window.addEventListener("resize", positionPopup);
        window.addEventListener("scroll", positionPopup, true);

        return () => {
            window.removeEventListener("resize", positionPopup);
            window.removeEventListener("scroll", positionPopup, true);
        };
    }, [forceBelow, isOpen]);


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
        <div
            className={`date-picker-field${
                error ? " date-picker-invalid" : ""
            }`}
        >

            {/* =================================================
                MAIN INPUT
            ================================================= */}

                <div ref={inputWrapperRef} className="date-picker-input-wrapper">

                <input
                    id={inputId}
                    name={name}
                    type="text"
                    autoComplete="off"
                    value={inputValue}
                    placeholder={placeholder}
                    onChange={handleInputChange}
                    onFocus={(event) => {
                        if (!openPicker()) {
                            event.currentTarget.blur();
                        }
                    }}
                    className="date-picker-input"
                />

                {label && (
                    <label
                        htmlFor={inputId}
                        className={`date-picker-label${
                            label === "Date of Original Appointment"
                                ? " date-picker-label-compact"
                                : ""
                        }`}
                    >
                        {label}
                    {required && (
                        <span className="required-mark"> *</span>
                    )}
                    </label>
                )}

                {showClearIcon && inputValue ? (
                    <button
                        type="button"
                        className="date-picker-icon"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                            event.stopPropagation();
                            clearDate();
                        }}
                        aria-label="Clear date"
                        title="Clear date"
                    >
                        <X size={18} />
                    </button>
                ) : (
                    <button
                        type="button"
                        className="date-picker-icon"
                        onClick={() => {
                            if (isOpen) {
                                closePicker();
                            } else {
                                const opened = openPicker();
                                if (
                                    opened &&
                                    !inputValue &&
                                    !allowClear &&
                                    !userClearedDateRef.current
                                ) {
                                    handleSelectDefault();
                                }
                            }
                        }}
                        aria-label="Open date picker"
                    >
                        <CalendarDays size={18} />
                    </button>
                )}

                {allowClear && !showClearIcon && inputValue && (
                    <button
                        type="button"
                        className="date-picker-clear"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={clearDate}
                        aria-label="Clear date"
                        title="Clear date"
                    >
                        <X size={14} />
                    </button>
                )}

            </div>

            {error && (
                <span className="field-error-icon" tabIndex={0} title={error}>
                    <AlertCircle size={16} />
                    {showErrorTooltip && (
                        <span className="field-error-tooltip">{error}</span>
                    )}
                </span>
            )}

            {/* =================================================
                PICKER
            ================================================= */}

            {isOpen && createPortal(
                <div
                    ref={pickerRef}
                    className={`date-picker-popup${popupSurfaceClass}`}
                    style={{ top: popupPosition.top, left: popupPosition.left }}
                >

                    {/* =========================================
                        HEADER
                    ========================================= */}

                    <div className="date-picker-header">

                        <div>

                            <span className="date-picker-header-label">
                                SELECT DATE
                            </span>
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
                                                selectedDate && index === 1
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
                                                selectedDate && index === 1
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
                                                selectedDate && index === 1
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
                            onClick={handleCancel}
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

                </div>,
                document.body,
            )}

        </div>
    );
}