import { Search, X } from "lucide-react";

import "../../styles/components/SearchBar.css";

// One typed search field for list/toolbar filtering. Filtering and debounce
// stay with the caller; this owns only the field, icon and clear affordance.
export default function SearchBar({
  value = "",
  onChange,
  onClear,
  placeholder = "Search",
  ariaLabel = placeholder,
  clearLabel = "Clear search",
  className = "",
  ...inputProps
}) {
  const clear = () => {
    if (onClear) onClear();
    else onChange?.({ target: { value: "" } });
  };

  return (
    <div className={`search-bar${className ? ` ${className}` : ""}`}>
      <Search size={16} className="search-bar-icon" aria-hidden="true" />
      <input
        {...inputProps}
        type="text"
        className="search-bar-input"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      {value ? (
        <button type="button" className="search-bar-clear" aria-label={clearLabel} onClick={clear}>
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
