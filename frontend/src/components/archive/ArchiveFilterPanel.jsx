import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Filter, X } from "lucide-react";

import SearchBar from "../ui/SearchBar";
import useDropdown from "../../hooks/useDropdown";

import "../../styles/components/EmployeeToolbar.css";

// Advanced filters for one archived list (Plantilla or Contract of Service /
// Job Order). The facet definitions come from the page, because each list has
// its own columns; the server applies the chosen values to the whole archived
// set (see stateFilterClause in recordStateController), not to the loaded page.
//
// `value` is { [facetKey]: [selectedValue, ...] } and every change is applied
// immediately — the same auto-apply behaviour as the Employees toolbar.
export default function ArchiveFilterPanel({
  groups = [],
  value = {},
  onChange = () => {},
  // The reference-data facets (operating unit, place) arrive after the page
  // loads; while they are on the way an empty group is not really empty.
  optionsLoading = false,
}) {
  const [isOpen, setIsOpen] = useDropdown();
  const [filterSearch, setFilterSearch] = useState("");
  const [panelStyle, setPanelStyle] = useState(null);

  const panelRef = useRef(null);
  const triggerRef = useRef(null);

  const selectedOf = (key) => (Array.isArray(value[key]) ? value[key] : []);

  const changeGroup = (key, values) => {
    onChange({ ...value, [key]: values });
  };

  const toggleValue = (key, optionValue, checked) => {
    const current = selectedOf(key);
    changeGroup(
      key,
      checked
        ? current.includes(optionValue)
          ? current
          : [...current, optionValue]
        : current.filter((item) => item !== optionValue),
    );
  };

  const activeChips = groups.flatMap((group) =>
    selectedOf(group.key).map((optionValue) => {
      const option = (group.options || []).find(
        (item) => String(item.value) === String(optionValue),
      );
      return {
        key: `${group.key}:${optionValue}`,
        label: `${group.title}: ${option ? option.label : optionValue}`,
        clear: () => toggleValue(group.key, optionValue, false),
      };
    }),
  );

  // Closing always clears the panel's own search box, so the next open starts
  // from the full facet list.
  const closePanel = useCallback(() => {
    setIsOpen(false);
    setFilterSearch("");
  }, [setIsOpen]);

  const totalSelected = activeChips.length;
  const hasFilters = totalSelected > 0;

  const resetAll = () => onChange({});

  const positionPanel = useCallback(() => {
    if (!triggerRef.current) return;
    const btn = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(640, vw * 0.92);
    let left = btn.right - panelWidth;
    if (left < 8) left = 8;
    if (left + panelWidth > vw - 8) left = vw - panelWidth - 8;

    const estimatedHeight = 460;
    let top = btn.bottom + 4;
    let maxHeight = vh - top - 12;
    if (maxHeight < 220 || top + estimatedHeight > vh) {
      top = btn.top - estimatedHeight - 4;
      if (top < 8) top = 8;
      maxHeight = btn.top - top - 4;
    }
    if (maxHeight < 200) maxHeight = 200;
    if (maxHeight > vh - 32) maxHeight = vh - 32;

    setPanelStyle({
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      width: `${panelWidth}px`,
      maxHeight: `${maxHeight}px`,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    positionPanel();
    const onResize = () => positionPanel();
    const onScroll = () => positionPanel();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [isOpen, positionPanel]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function handleClickOutside(event) {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target)
      ) {
        closePanel();
      }
    }
    function handleKey(event) {
      if (event.key === "Escape") closePanel();
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, closePanel]);

  const term = filterSearch.trim().toLowerCase();
  const visibleGroups = groups
    .map((group) => {
      if (!term) return group;
      const titleMatches = group.title.toLowerCase().includes(term);
      const options = (group.options || []).filter((option) =>
        String(option.label).toLowerCase().includes(term),
      );
      if (!titleMatches && options.length === 0) return null;
      return { ...group, options: titleMatches ? group.options : options };
    })
    .filter(Boolean);

  return (
    <div className="archive-filter-panel">
      <button
        type="button"
        ref={triggerRef}
        className={`employees-filters-btn${isOpen ? " active" : ""}`}
        onClick={() => (isOpen ? closePanel() : setIsOpen(true))}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Filter size={16} />
        <span>Filters</span>
        {totalSelected > 0 && (
          <span className="employees-filters-count">{totalSelected}</span>
        )}
      </button>

      {hasFilters && (
        <div className="employees-active-chips">
          {activeChips.map((chip) => (
            <button
              type="button"
              key={chip.key}
              className="employees-chip"
              onClick={chip.clear}
            >
              {chip.label}
              <span className="employees-chip-x">×</span>
            </button>
          ))}
          <button type="button" className="employees-clear-all" onClick={resetAll}>
            Clear all
          </button>
        </div>
      )}

      {isOpen && panelStyle && (
        <div
          className="employees-advanced-panel"
          ref={panelRef}
          role="dialog"
          aria-label="Advanced filters"
          style={panelStyle}
        >
          <div className="employees-advanced-header">
            <h4>Filter archived records</h4>
            <button
              type="button"
              className="employees-advanced-close"
              aria-label="Close advanced filters"
              onClick={closePanel}
            >
              <X size={16} />
            </button>
          </div>

          <SearchBar
            placeholder="Search filters..."
            value={filterSearch}
            onChange={(event) => setFilterSearch(event.target.value)}
          />

          <div className="employees-advanced-body">
            {visibleGroups.map((group) => (
              <div className="employees-advanced-group" key={group.key}>
                <div className="employees-advanced-group-title">{group.title}</div>
                <div className="employees-advanced-options">
                  {(group.options || []).map((option) => (
                    <label
                      key={option.value}
                      className="employees-advanced-option"
                    >
                      <input
                        type="checkbox"
                        checked={selectedOf(group.key)
                          .map(String)
                          .includes(String(option.value))}
                        onChange={(event) =>
                          toggleValue(group.key, option.value, event.target.checked)
                        }
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                  {(group.options || []).length === 0 && (
                    <span className="archive-filter-empty">
                      {optionsLoading ? "Loading options…" : "No options yet."}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="employees-advanced-footer">
            <button
              type="button"
              className="employees-advanced-reset"
              onClick={() => clearGroupOnReset(groups, onChange)}
            >
              Reset
            </button>
            <button
              type="button"
              className="employees-advanced-apply"
              onClick={closePanel}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Reset clears every facet at once (the chips' "Clear all" does the same), so
// the footer button is never a half-reset.
function clearGroupOnReset(groups, onChange) {
  const next = {};
  for (const group of groups) next[group.key] = [];
  onChange(next);
}
