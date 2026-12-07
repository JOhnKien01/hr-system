import { useEffect, useRef, useState } from "react";
import { X, AlertCircle, ChevronDown } from "lucide-react";
import { cleanDisplayLabel } from "../../utils/display";
import useDropdown from "../../hooks/useDropdown";
import "../../styles/components/Addform.css";

// Reusable labeled input — accepts an optional `error` message and `wrapperStyle`
// to control this field's width/flex within a form-row. Pass `required` to
// mark the field with a red asterisk in the floating label.
export function Field({ label, error, wrapperStyle, required, autoComplete = "off", ...props }) {
  return (
    <label
      className={`field${error ? " field-invalid" : ""}`}
      style={wrapperStyle}
    >
      <input {...props} autoComplete={autoComplete} placeholder=" " />
      <span className="field-label">
        {label}
        {required && <span className="required-mark"> *</span>}
      </span>
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}
    </label>
  );
}

// Searchable combo field — click-only by default (typing disabled), resolves
// back to the real underlying value/ID. Reused across every combo dropdown
// EXCEPT Plantilla Item, which uses the shared PlantillaComboField so it can
// stay a real type-to-filter search box without affecting this one.
// options: array of { value, label }
// Uses a fully custom dropdown list (not native <datalist>) so it can be styled to match the app
// Also accepts an optional `error` message and `wrapperStyle` (width/flex override)
export function ComboField({
  label,
  name,
  options,
  value,
  onSelect,
  error,
  wrapperStyle,
  required,
  readOnly = true,
  // Opt-in: render a chevron on the right edge so the field reads as a
  // dropdown at a glance. Off by default because some layouts place their
  // own trailing affordance in that corner.
  showChevron = false,
  // Opt-in: smooth-scroll the open dropdown into view. Only needed
  // where the list renders IN FLOW below the input (e.g. the Promote
  // modal) so the user can see every option; skipped by default
  // because the standard absolute-positioned dropdown would otherwise
  // scroll the whole page.
  scrollIntoViewOnOpen = false,
  placeholder = " ",
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? cleanDisplayLabel(found.label) : "";
  });

  const [isOpen, setIsOpen] = useDropdown();
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);
  const dropdownRef = useRef(null);

  // Keep the displayed text in sync if the underlying `value` prop changes
  // from outside (e.g. handlePlantillaSelect resetting a field). Done
  // during render (not in a useEffect) to avoid an extra render pass and
  // a synchronous setState-in-effect warning — React re-renders
  // immediately when state changes mid-render, before anything is painted.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    const found = options.find((o) => String(o.value) === String(value));
    setQuery(found ? cleanDisplayLabel(found.label) : "");
  }

  const filteredOptions = options.filter((o) =>
    cleanDisplayLabel(o.label).toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsOpen]);

  // Bring the just-opened list fully into view ("nearest" scrolls the
  // least amount needed — no jump when it is already visible).
  useEffect(() => {
    if (isOpen && scrollIntoViewOnOpen) {
      dropdownRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [isOpen, scrollIntoViewOnOpen]);

  const selectOption = (opt) => {
    setQuery(cleanDisplayLabel(opt.label));
    onSelect(name, opt.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };


  // Click-only fields reopen on focus; clicking the already-focused field
  // again closes the menu. Searchable fields keep it open so typing works.
  const handleTriggerMouseDown = (event) => {
    if (readOnly && isOpen && document.activeElement === event.currentTarget) {
      setIsOpen(false);
    }
  };

  const handleClear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setQuery("");
    onSelect(name, "");
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (o) => o.label.toLowerCase() === typed.toLowerCase(),
    );
    onSelect(name, match ? match.value : "");
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        Math.min(prev + 1, filteredOptions.length - 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div
      className={`field combo-field${error ? " field-invalid" : ""}${
        query ? " has-value" : ""
      }`}
      style={wrapperStyle}
      ref={wrapperRef}
    >
      <input
        name={name}
        value={query}
        onChange={readOnly ? undefined : handleInputChange}
        onMouseDown={readOnly ? handleTriggerMouseDown : undefined}
        onFocus={() => setIsOpen(true)}
        onKeyDown={readOnly ? undefined : handleKeyDown}
        autoComplete="off"
        placeholder={placeholder}
        readOnly={readOnly}
      />
      <span className="field-label">
        {label}
        {required && <span className="required-mark"> *</span>}
      </span>
      {query && (
        <button
          type="button"
          className="combo-clear-btn"
          onClick={handleClear}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={`Clear ${label}`}
          tabIndex={-1}
        >
          <X size={14} />
        </button>
      )}

      {showChevron && !query && (
        <button
          type="button"
          className={`combo-chevron${isOpen ? " open" : ""}`}
          onClick={() => setIsOpen((previous) => !previous)}
          aria-label={`Toggle ${label} options`}
          aria-expanded={isOpen}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}

      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}

      {isOpen && filteredOptions.length > 0 && (
        <ul ref={dropdownRef} className="combo-dropdown">
          {filteredOptions.map((opt, index) => (
            <li
              key={opt.value}
              className={
                "combo-option" +
                (index === highlightedIndex ? " highlighted" : "")
              }
              onMouseDown={() => selectOption(opt)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {cleanDisplayLabel(opt.label)}
            </li>
          ))}
        </ul>
      )}

      {isOpen && filteredOptions.length === 0 && (
        <ul ref={dropdownRef} className="combo-dropdown">
          <li className="combo-option combo-empty">No matches found</li>
        </ul>
      )}
    </div>
  );
}