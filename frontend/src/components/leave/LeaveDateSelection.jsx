import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarRange, X } from "lucide-react";
import LeaveCalendar from "./LeaveCalendar";
import LeaveParticularSidebar from "./LeaveParticularSidebar";
import {
  LEAVE_PARTICULARS,
  MONTH_NAMES,
  SHARED_REMARKS_KEY,
  formatIsoLabel,
  ledgerMonthYear,
  particularAmount,
  requiredDateCount,
} from "../../utils/leaveParticulars";
import "../../styles/components/LeaveDateSelection.css";

function storedDates(draft) {
  return (
    draft?.particularDates ||
    draft?.particular_dates?.dates ||
    draft?.particular_dates?.particularDates ||
    {}
  );
}

function storedRemarks(draft) {
  return (
    draft?.particularRemarks ||
    draft?.particular_dates?.remarks ||
    draft?.particular_dates?.particularRemarks ||
    {}
  );
}

function sortedUnique(dates) {
  return [...new Set(Array.isArray(dates) ? dates : [])].sort();
}

export default function LeaveDateSelection({
  open,
  onClose,
  draft,
  onChange,
  disabled = false,
  anchorEl = null,
}) {
  const { year: ledgerYear, month: ledgerMonth } = ledgerMonthYear(draft || {});

  const [viewYear, setViewYear] = useState(ledgerYear);
  const [viewMonth, setViewMonth] = useState(ledgerMonth);
  const [localDates, setLocalDates] = useState({});
  const [localRemarks, setLocalRemarks] = useState({});
  const [othersText, setOthersText] = useState("");
  const [activeKey, setActiveKey] = useState(null);
  const [notice, setNotice] = useState("");
  const popupRef = useRef(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  // Re-seed the draft only when the modal opens (or the row it edits changes),
  // never on the re-renders caused by selecting dates in here.
  const seededFor = useRef(null);
  useEffect(() => {
    if (!open) {
      seededFor.current = null;
      return;
    }
    if (seededFor.current === draft) return;
    seededFor.current = draft;

    const { year, month } = ledgerMonthYear(draft || {});
    const dates = storedDates(draft || {});
    setViewYear(year);
    setViewMonth(month);
    setLocalDates(
      Object.fromEntries(
        Object.entries(dates || {}).map(([key, value]) => [key, sortedUnique(value)])
      )
    );
    setLocalRemarks({ ...(storedRemarks(draft || {}) || {}) });
    setOthersText(String(draft?.othersDays || ""));
    setActiveKey(
      LEAVE_PARTICULARS.find(
        (particular) =>
          particular.calendar &&
          requiredDateCount(draft || {}, particular.key) > 0
      )?.key || null
    );
    setNotice("");
  }, [open, draft]);

  // The popover is placed next to the icon that opened it (below when there is
  // room, above otherwise) and clamped inside the viewport, so no backdrop is
  // needed and the ledger stays visible behind it.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const popup = popupRef.current;
      if (!popup) return;
      const padding = 10;
      const gap = 6;
      const box = popup.getBoundingClientRect();
      const rect = anchorEl?.getBoundingClientRect?.();
      let top;
      let left;
      if (rect) {
        const below = window.innerHeight - rect.bottom - gap;
        const above = rect.top - gap;
        top =
          below >= box.height || below >= above
            ? Math.min(rect.bottom + gap, window.innerHeight - box.height - padding)
            : Math.max(padding, rect.top - box.height - gap);
        // Prefer aligning the left edge with the trigger; a wide popover near
        // the right side of the table flips to align its right edge instead and
        // is then clamped inside the viewport.
        left = rect.left;
        if (left + box.width > window.innerWidth - padding) {
          left = rect.right - box.width;
        }
        left = Math.max(
          padding,
          Math.min(left, window.innerWidth - box.width - padding)
        );
      } else {
        top = (window.innerHeight - box.height) / 2;
        left = (window.innerWidth - box.width) / 2;
      }
      setPosition({ top: Math.max(padding, top), left: Math.max(padding, left) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorEl]);

  // Popover, not modal: a click outside or Escape closes it, clicks inside the
  // calendar/sidebar do not.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (popupRef.current?.contains(event.target)) return;
      if (anchorEl?.contains?.(event.target)) return;
      if (disabled) return;
      onClose?.();
    };
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, anchorEl, onClose, disabled]);

  // Only categories with an entered amount produce a selectable entry.
  const calendarItems = useMemo(
    () =>
      LEAVE_PARTICULARS.filter(
        (particular) =>
          particular.calendar && requiredDateCount(draft || {}, particular.key) > 0
      ).map((particular) => ({
        particular,
        amount: particularAmount(draft || {}, particular.key),
        required: requiredDateCount(draft || {}, particular.key),
        selected: sortedUnique(localDates?.[particular.key]),
      })),
    [draft, localDates]
  );

  const activeItem =
    calendarItems.find((item) => item.particular.key === activeKey) || null;

  const othersAmount = particularAmount(draft || {}, "othersDays");
  const showOthers = othersAmount > 0 || othersText.trim() !== "";

  const duplicateOwnerOf = (iso, ignoreKey) =>
    LEAVE_PARTICULARS.find(
      (particular) =>
        particular.calendar &&
        particular.key !== ignoreKey &&
        (localDates?.[particular.key] || []).includes(iso)
    ) || null;

  const toggleDate = (iso) => {
    if (disabled) return;
    if (!activeItem) {
      setNotice("Select a leave particular on the right before picking dates.");
      return;
    }

    const owner = duplicateOwnerOf(iso, activeKey);
    if (owner) {
      setNotice(
        `${formatIsoLabel(iso)} is already assigned to ${owner.short}. Remove it there first.`
      );
      return;
    }

    const alreadySelected = activeItem.selected.includes(iso);
    if (!alreadySelected && activeItem.selected.length >= activeItem.required) {
      setNotice(
        `Selection limit reached: ${activeItem.required} of ${activeItem.required} days.`
      );
      return;
    }

    setNotice("");
    setLocalDates((previous) => {
      const next = new Set(previous?.[activeKey] || []);
      if (next.has(iso)) next.delete(iso);
      else next.add(iso);
      return { ...previous, [activeKey]: [...next].sort() };
    });
  };

  const stepMonth = (delta) => {
    setViewYear((year) => {
      const month = viewMonth + delta;
      if (month < 1) return year - 1;
      if (month > 12) return year + 1;
      return year;
    });
    setViewMonth((month) => {
      const next = month + delta;
      if (next < 1) return 12;
      if (next > 12) return 1;
      return next;
    });
  };

  // UT is the only particular that may be saved without any selected date:
  // its date selection is optional, so it never counts toward the missing
  // total (excess selections still block Save).
  const missingCount = calendarItems.reduce(
    (total, item) =>
      item.particular.key === "utDays"
        ? total
        : total + Math.max(0, item.required - item.selected.length),
    0
  );
  const excessCount = calendarItems.reduce(
    (total, item) => total + Math.max(0, item.selected.length - item.required),
    0
  );
  const allValid = missingCount === 0 && excessCount === 0;

  const handleSave = () => {
    if (disabled) return;
    if (!allValid) {
      setNotice(
        excessCount > 0
          ? `Remove ${excessCount} excess date${excessCount === 1 ? "" : "s"} before saving.`
          : `Select ${missingCount} more date${missingCount === 1 ? "" : "s"} before saving.`
      );
      return;
    }
    onChange?.("particularDates", localDates);
    onChange?.("particularRemarks", localRemarks);
    onChange?.("othersDays", othersText.toUpperCase());
    onClose?.();
  };

  if (!open) return null;

  // No entered leave amount means there is nothing to pick dates for: the
  // calendar is hidden and the popover shrinks to its sidebar alone.
  const hasCalendar = calendarItems.length > 0;

  return createPortal(
    <div
      ref={popupRef}
      className={`leave-date-selection-popover${hasCalendar ? "" : " leave-date-selection-popover--sidebar-only"} force-light-theme`}
      style={{ top: position.top, left: position.left }}
    >
      <div
        className="leave-date-selection-modal"
        role="dialog"
        aria-labelledby="leave-date-selection-title"
      >
        <header className="leave-date-selection-header">
          <div className="leave-date-selection-heading">
            <span className="leave-date-selection-icon" aria-hidden="true">
              <CalendarRange size={16} />
            </span>
            <div className="leave-date-selection-heading-text">
              <h2 id="leave-date-selection-title">Leave Particular Date Selection</h2>
              <p className="leave-date-selection-subtitle">
                Period: {MONTH_NAMES[ledgerMonth - 1]} {ledgerYear}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="leave-date-selection-close"
            onClick={onClose}
            disabled={disabled}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div
          className={`leave-date-selection-body${hasCalendar ? "" : " is-sidebar-only"}`}
        >
          {hasCalendar ? (
            <div className="leave-date-selection-calendar-column">
              <LeaveCalendar
                year={viewYear}
                month={viewMonth}
                ledgerYear={ledgerYear}
                ledgerMonth={ledgerMonth}
                assignments={localDates}
                activeKey={activeKey}
                activeLabel={activeItem?.particular.label || ""}
                onToggleDate={toggleDate}
                onPrevMonth={() => stepMonth(-1)}
                onNextMonth={() => stepMonth(1)}
                canPrevMonth={false}
                canNextMonth={false}
                disabled={disabled}
              />
              {notice && (
                <p className="leave-date-selection-notice" role="status">
                  {notice}
                </p>
              )}
            </div>
          ) : null}

          <LeaveParticularSidebar
            items={calendarItems}
            activeKey={activeKey}
            disabled={disabled}
            onSelect={setActiveKey}
            remarks={localRemarks?.[SHARED_REMARKS_KEY] || ""}
            onRemarksChange={(value) =>
              setLocalRemarks((previous) => ({
                ...previous,
                [SHARED_REMARKS_KEY]: value,
              }))
            }
            others={{
              visible: showOthers,
              amount: othersAmount,
              text: othersText,
              onChange: setOthersText,
            }}
          />
        </div>

        <footer className="leave-date-selection-footer">
          <span
            className={`leave-date-selection-status${
              allValid ? " is-complete" : ""
            }`}
          >
            {calendarItems.length === 0
              ? "No date-based leave amounts entered."
              : excessCount > 0
                ? `Remove ${excessCount} excess date${excessCount === 1 ? "" : "s"}.`
                : missingCount > 0
                  ? `${missingCount} date${missingCount === 1 ? "" : "s"} still to select.`
                  : "All leave dates selected."}
          </span>
          <div className="leave-date-selection-actions">
            <button
              type="button"
              className="leave-date-selection-cancel"
              onClick={onClose}
              disabled={disabled}
            >
              Cancel
            </button>
            <button
              type="button"
              className="leave-date-selection-save"
              onClick={handleSave}
              disabled={disabled || !allValid}
            >
              Save
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
