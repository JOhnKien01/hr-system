import { useEffect, useRef } from "react";
import { ArrowUpDown, ChevronDown } from "lucide-react";

import useDropdown from "../../hooks/useDropdown";
import { SORT_DIRECTION } from "../../utils/positionHistory";

const OPTIONS = [
  { value: SORT_DIRECTION.recent, label: "Most Recent First" },
  { value: SORT_DIRECTION.oldest, label: "Oldest First" },
];

// Small toolbar menu for the chronological order. The two orders map to the
// existing app dropdown conventions (useDropdown + outside-click + Escape).
export default function PositionHistorySortMenu({ value, onChange }) {
  const [open, setOpen] = useDropdown();
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [setOpen]);

  const selected = OPTIONS.find((option) => option.value === value) || OPTIONS[0];

  return (
    <div className="phd-sort" ref={wrapperRef}>
      <button
        type="button"
        className="phd-tool-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Sort holders: ${selected.label}`}
        onClick={() => setOpen((previous) => !previous)}
      >
        <ArrowUpDown size={15} aria-hidden="true" />
        <span>{selected.label}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`phd-tool-chevron${open ? " open" : ""}`}
        />
      </button>

      {open && (
        <ul className="phd-sort-panel" role="listbox" aria-label="Sort holders">
          {OPTIONS.map((option) => (
            <li key={option.value} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={`phd-sort-option${option.value === value ? " is-active" : ""}`}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
