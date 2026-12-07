import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "../../styles/components/AddServiceRecordForm.css";
import { cleanDisplayLabel } from "../../utils/display";
import useDropdown from "../../hooks/useDropdown";
import { lightSurfaceClass } from "../../utils/lightSurface";

export default function ServiceComboField({ value, options, onSelect, ariaLabel, disabled, placeholder = "Select", allowFreeText = false, invalid = false, title }) {
  const [query, setQuery] = useState(() => {
    const selected = options.find((option) => String(option.value) === String(value));
    if (selected) return cleanDisplayLabel(selected.label);
    // Free-text mode keeps custom values that are not in the option list.
    return allowFreeText && value ? String(value) : "";
  });
  const [isOpen, setIsOpen] = useDropdown();
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const wrapperRef = useRef(null);

  // The list is portalled to <body>, so it cannot inherit the Light Mode
  // scope of the Add form that opened it by ancestry. The class is read from
  // the field's own ancestors when the list opens.
  const [surfaceClass, setSurfaceClass] = useState("");
  const dropdownRef = useRef(null);
  const textareaRef = useRef(null);

  const [previousValue, setPreviousValue] = useState(value);
  if (value !== previousValue) {
    setPreviousValue(value);
    const selected = options.find((option) => String(option.value) === String(value));
    setQuery(selected ? cleanDisplayLabel(selected.label) : (allowFreeText && value ? String(value) : ""));
  }

  const filteredOptions = options.filter((option) => (
    cleanDisplayLabel(option.label).toLowerCase().includes(query.toLowerCase())
  ));

  useLayoutEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "34px";
    textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
  }, [query]);

  const DROPDOWN_MAX_HEIGHT = 360;

  const updateDropdownPosition = () => {
    if (!wrapperRef.current) return;
    const bounds = wrapperRef.current.getBoundingClientRect();
    const gap = 7;
    const spaceBelow = window.innerHeight - bounds.bottom - gap;
    const spaceAbove = bounds.top - gap;
    const openUpward = spaceBelow < DROPDOWN_MAX_HEIGHT && spaceAbove > spaceBelow;
    const width = Math.min(Math.max(bounds.width, 300), window.innerWidth - 16);
    const left = Math.min(Math.max(8, bounds.left), window.innerWidth - width - 8);
    setDropdownPosition({
      left,
      top: openUpward ? bounds.bottom - gap : bounds.bottom + gap,
      width,
      maxHeight: Math.max(120, openUpward ? spaceAbove : spaceBelow),
      openUpward,
    });
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      // The list is portalled to <body>, so it is not inside the wrapper:
      // clicking or scrollbar-dragging inside it must not dismiss the menu.
      if (!wrapperRef.current?.contains(event.target) && !dropdownRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    updateDropdownPosition();
    window.addEventListener("resize", updateDropdownPosition);
    window.addEventListener("scroll", updateDropdownPosition, true);
    return () => {
      window.removeEventListener("resize", updateDropdownPosition);
      window.removeEventListener("scroll", updateDropdownPosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!dropdownRef.current || !dropdownPosition) return;
    dropdownRef.current.style.left = `${dropdownPosition.left}px`;
    dropdownRef.current.style.top = `${dropdownPosition.top}px`;
    dropdownRef.current.style.width = `${dropdownPosition.width}px`;
    dropdownRef.current.style.maxHeight = `${dropdownPosition.maxHeight}px`;
    dropdownRef.current.classList.toggle("opens-upward", !!dropdownPosition.openUpward);
  }, [dropdownPosition]);

  const selectOption = (option) => {
    setQuery(cleanDisplayLabel(option.label));
    onSelect(option.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setQuery("");
    onSelect("");
    setSurfaceClass(lightSurfaceClass(wrapperRef.current));
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (event) => {
    const typed = event.target.value;
    setQuery(typed);
    setSurfaceClass(lightSurfaceClass(wrapperRef.current));
    setIsOpen(true);
    setHighlightedIndex(-1);
    const match = options.find((option) => cleanDisplayLabel(option.label).toLowerCase() === typed.toLowerCase());
    // In free-text mode an unmatched value is kept as-is instead of cleared,
    // so the user can submit designations that are not in the list.
    onSelect(match ? match.value : (allowFreeText ? typed : ""));
  };

  const openDropdown = () => {
    // Show the full option list on open; the query filter only applies
    // while the user is typing, otherwise the list collapses to the
    // current selection and other options become unreachable.
    setQuery(() => {
      const selected = options.find((option) => String(option.value) === String(value));
      return selected ? cleanDisplayLabel(selected.label) : (allowFreeText && value ? String(value) : "");
    });
    setSurfaceClass(lightSurfaceClass(wrapperRef.current));
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (event) => {
    if (!isOpen) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((previous) => Math.min(previous + 1, filteredOptions.length - 1));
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
    <div className={`previous-service-combo${invalid ? " previous-service-required-field" : ""}`} ref={wrapperRef} title={title}>
      <textarea
        ref={textareaRef}
        rows={1}
        value={query}
        onChange={handleInputChange}
        onFocus={openDropdown}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
      />
      {query && (
        <button
          type="button"
          className="previous-service-combo-clear"
          onClick={handleClear}
          onMouseDown={(event) => event.preventDefault()}
          aria-label={`Clear ${ariaLabel}`}
          tabIndex={-1}
        >
          <X size={12} />
        </button>
      )}
      {isOpen && filteredOptions.length > 0 && dropdownPosition && createPortal(
        <ul
          ref={dropdownRef}
          className={`previous-service-combo-dropdown${surfaceClass}`}
        >
          {filteredOptions.map((option, index) => (
            <li
              key={option.value}
              className={index === highlightedIndex ? "highlighted" : ""}
              onMouseDown={() => selectOption(option)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {cleanDisplayLabel(option.label)}
            </li>
          ))}
        </ul>,
        document.body,
      )}
      {isOpen && filteredOptions.length === 0 && dropdownPosition && createPortal(
        <ul
          ref={dropdownRef}
          className={`previous-service-combo-dropdown${surfaceClass}`}
        >
          <li className="combo-empty">
            {allowFreeText ? "No matches — your text will be saved as typed" : "No matches found"}
          </li>
        </ul>,
        document.body,
      )}
    </div>
  );
}
