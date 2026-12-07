import { useEffect, useState, useRef } from "react";
import { X, AlertCircle } from "lucide-react";
import "../../styles/components/Addform.css";
import { cleanDisplayLabel } from "../../utils/display";
import useDropdown from "../../hooks/useDropdown";

export default function PlantillaComboField({
  label,
  name,
  options,
  value,
  onSelect,
  error,
  wrapperStyle,
  required,
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((option) => String(option.value) === String(value));
    return found ? cleanDisplayLabel(found.label) : "";
  });
  const [isOpen, setIsOpen] = useDropdown();
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  const [previousValue, setPreviousValue] = useState(value);
  if (value !== previousValue) {
    setPreviousValue(value);
    const found = options.find((option) => String(option.value) === String(value));
    setQuery(found ? cleanDisplayLabel(found.label) : "");
  }

  const filteredOptions = options.filter((option) =>
    cleanDisplayLabel(option.label).toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsOpen]);

  const selectOption = (option) => {
    setQuery(cleanDisplayLabel(option.label));
    onSelect(name, option.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setQuery("");
    onSelect(name, "");
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (event) => {
    const typed = event.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (event) => {
    if (!isOpen) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((previous) =>
        Math.min(previous + 1, filteredOptions.length - 1),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((previous) => Math.max(previous - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (event.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div className={`field combo-field${error ? " field-invalid" : ""}`} style={wrapperStyle} ref={wrapperRef}>
      <input
        name={name}
        value={query}
        onChange={handleInputChange}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        placeholder=" "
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
          onMouseDown={(event) => event.preventDefault()}
          aria-label={`Clear ${label}`}
          tabIndex={-1}
        >
          <X size={14} />
        </button>
      )}
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}

      {isOpen && (
        <ul className="combo-dropdown">
          {filteredOptions.length > 0 ? filteredOptions.map((option, index) => (
            <li
              key={option.value}
              className={`combo-option${index === highlightedIndex ? " highlighted" : ""}`}
              onMouseDown={() => selectOption(option)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {cleanDisplayLabel(option.label)}
            </li>
          )) : (
            <li className="combo-option combo-empty">No matches found</li>
          )}
        </ul>
      )}
    </div>
  );
}
