import { useState, useRef, useCallback, useEffect } from "react";
import "../../styles/pages/ContractOfService.css";
import "../../styles/components/ContractServiceToolbar.css";
import "../../styles/components/EmployeeToolbar.css";
import FilterDropdown from "../ui/FilterDropdown";
import SearchBar from "../ui/SearchBar";
import TagDot from "../tags/TagDot";
import useDropdown from "../../hooks/useDropdown";
import { EXPIRATION_FILTER_OPTIONS, EXPIRATION_FILTER } from "../../utils/contractExpiration";

export default function ContractofServiceToolbar({
  search,
  setSearch,
  status,
  setStatus,
  sex,
  setSex,
  civilStatus,
  setCivilStatus,
  civilStatusOptions = [],
  expiration,
  setExpiration,
  statusOptions = [],
  sexOptions = [],
  dateAdded = [],
  setDateAdded = () => {},
  tagFilter = [],
  setTagFilter = () => {},
  tagOptions = [],
}) {
  const [advancedOpen, setAdvancedOpen] = useDropdown();
  const [panelStyle, setPanelStyle] = useState({});
  const filtersBtnRef = useRef(null);
  const panelRef = useRef(null);

  const positionPanel = useCallback(() => {
    if (!filtersBtnRef.current) return;
    const btn = filtersBtnRef.current.getBoundingClientRect();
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

  useEffect(() => {
    if (!advancedOpen) return;
    positionPanel();
    const onResize = () => positionPanel();
    const onScroll = () => positionPanel();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [advancedOpen, positionPanel]);

  useEffect(() => {
    if (!advancedOpen) return;
    function handleClickOutside(e) {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        filtersBtnRef.current &&
        !filtersBtnRef.current.contains(e.target)
      ) {
        setAdvancedOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [advancedOpen, setAdvancedOpen]);

  const tagArr = (Array.isArray(tagFilter) ? tagFilter : tagFilter ? [tagFilter] : []).map(String);
  const tagLabel = (id) => {
    const found = tagOptions.find((tag) => String(tag.tag_id) === String(id));
    return found ? found.name : `Tag #${id}`;
  };

  const activeFilters = [
    search && { key: "search", label: search, clear: () => setSearch("") },
    sex && { key: "sex", label: sex, clear: () => setSex("") },
    civilStatus && { key: "civilStatus", label: civilStatus, clear: () => setCivilStatus("") },
    status && { key: "status", label: status, clear: () => setStatus("") },
    expiration && {
      key: "expiration",
      label:
        EXPIRATION_FILTER_OPTIONS.find((o) => o.value === expiration)?.label ||
        expiration,
      clear: () => setExpiration(""),
    },
    ...tagArr.map((v) => ({
      key: `tag:${v}`,
      label: `Tag: ${tagLabel(v)}`,
      clear: () => setTagFilter((prev) => (Array.isArray(prev) ? prev : prev ? [prev] : []).map(String).filter((x) => x !== v)),
    })),
    dateAdded.length > 0 && {
      key: "dateAdded",
      label: `Date Added: ${dateAdded
        .map((v) =>
          v === "newest"
            ? "Newest"
            : v === "oldest"
            ? "Oldest"
            : v.replace(/_/g, " "),
        )
        .join(", ")}`,
      clear: () => setDateAdded([]),
    },
  ].filter(Boolean);

  const resetFilters = () => {
    setSearch("");
    setSex("");
    setCivilStatus("");
    setStatus("");
    setExpiration("");
    setTagFilter([]);
    setDateAdded([]);
  };

  const toggleDateAdded = (value, checked) => {
    if (checked) setDateAdded((prev) => [...prev, value]);
    else setDateAdded((prev) => prev.filter((v) => v !== value));
  };

  const statusChoices = [
    { value: "Job Order", label: "Job Order" },
    { value: "Contract of Service", label: "Contract of Service" },
  ];

  const sexChoices = ["Male", "Female"];

  return (
    <div className="contract-service-toolbar-wrapper">
      <div className="contract-service-toolbar search-filter-row">
        <SearchBar
          className="search-bar--uppercase"
          placeholder="Search by Name or Position Title"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="contract-service-filter contract-service-sex-filter">
          <FilterDropdown
            label="Sex"
            value={sex}
            onChange={setSex}
            options={sexChoices.map((s) => ({ value: s, label: s }))}
          />
        </div>

        <div className="contract-service-filter contract-service-civil-status-filter">
          <FilterDropdown
            label="Civil Status"
            value={civilStatus}
            onChange={setCivilStatus}
            options={civilStatusOptions.map((s) => ({ value: s, label: s }))}
          />
        </div>

        <div className="contract-service-filter contract-service-status-filter">
          <FilterDropdown
            label="Employment Status"
            value={status}
            onChange={setStatus}
            options={statusChoices}
          />
        </div>

        <div className="contract-service-filter contract-service-expiration-filter">
          <FilterDropdown
            label="Expiration"
            allLabel="All Contracts"
            value={expiration}
            onChange={setExpiration}
            options={EXPIRATION_FILTER_OPTIONS}
          />
        </div>

        <div className="employees-toolbar-actions">
          <button
            type="button"
            ref={filtersBtnRef}
            className={`employees-filters-btn${advancedOpen ? " active" : ""}`}
            onClick={() => setAdvancedOpen((p) => !p)}
            aria-expanded={advancedOpen}
            aria-haspopup="dialog"
          >
            <span>Filters</span>
            {activeFilters.length > 0 && (
              <span className="employees-filters-count">{activeFilters.length}</span>
            )}
          </button>
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="employees-active-chips">
          {activeFilters.map((filter) => (
            <button type="button" key={filter.key} className="employees-chip" onClick={filter.clear}>
              {filter.label}
              <span className="employees-chip-x">×</span>
            </button>
          ))}
          <button type="button" className="employees-clear-all" onClick={resetFilters}>
            Clear all
          </button>
        </div>
      )}

      {advancedOpen && (
        <div
          ref={panelRef}
          className="employees-advanced-panel"
          role="dialog"
          aria-label="Advanced filters"
          style={panelStyle}
        >
          <div className="employees-advanced-header">
            <h4>Filter employees</h4>
            <button
              type="button"
              className="employees-advanced-close"
              aria-label="Close advanced filters"
              onClick={() => setAdvancedOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="employees-advanced-body">
            <div className="employees-advanced-group">
              <div className="employees-advanced-group-title">Sex</div>
              <div className="employees-advanced-options">
                {sexChoices.map((opt) => (
                  <label key={opt} className="employees-advanced-option">
                    <input
                      type="checkbox"
                      checked={sex === opt}
                      onChange={(e) => setSex(e.target.checked ? opt : "")}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="employees-advanced-group">
              <div className="employees-advanced-group-title">Civil Status</div>
              <div className="employees-advanced-options">
                {civilStatusOptions.map((opt) => (
                  <label key={opt} className="employees-advanced-option">
                    <input
                      type="checkbox"
                      checked={civilStatus === opt}
                      onChange={(e) => setCivilStatus(e.target.checked ? opt : "")}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="employees-advanced-group">
              <div className="employees-advanced-group-title">Employment Status</div>
              <div className="employees-advanced-options">
                {statusChoices.map((opt) => (
                  <label key={opt.value} className="employees-advanced-option">
                    <input
                      type="checkbox"
                      checked={status === opt.value}
                      onChange={(e) => setStatus(e.target.checked ? opt.value : "")}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="employees-advanced-group">
              <div className="employees-advanced-group-title">Expiration</div>
              <div className="employees-advanced-options">
                {EXPIRATION_FILTER_OPTIONS.map((opt) => (
                  <label key={opt.value} className="employees-advanced-option">
                    <input
                      type="checkbox"
                      checked={expiration === opt.value}
                      onChange={(e) => setExpiration(e.target.checked ? opt.value : "")}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {tagOptions.length > 0 && (
              <div className="employees-advanced-group">
                <div className="employees-advanced-group-title">Tags</div>
                <div className="employees-advanced-options">
                  {tagOptions.map((tag) => {
                    const value = String(tag.tag_id);
                    const checked = tagArr.includes(value);
                    return (
                      <label key={tag.tag_id} className="employees-advanced-option">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setTagFilter((prev) => {
                              const arr = (Array.isArray(prev) ? prev : prev ? [prev] : []).map(String);
                              if (e.target.checked) return arr.includes(value) ? arr : [...arr, value];
                              return arr.filter((v) => v !== value);
                            })
                          }
                        />
                        <TagDot color={tag.color} size={8} />
                        <span>{tag.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="employees-advanced-group">
              <div className="employees-advanced-group-title">Date Added</div>
              <div className="employees-advanced-options">
                {[
                  { value: "newest", label: "Newest" },
                  { value: "oldest", label: "Oldest" },
                  { value: "this_week", label: "This week" },
                  { value: "last_week", label: "Last week" },
                  { value: "this_month", label: "This month" },
                  { value: "last_month", label: "Last month" },
                  { value: "this_year", label: "This year" },
                  { value: "last_year", label: "Last year" },
                ].map((opt) => (
                  <label key={opt.value} className="employees-advanced-option">
                    <input
                      type="checkbox"
                      checked={dateAdded.includes(opt.value)}
                      onChange={(e) => toggleDateAdded(opt.value, e.target.checked)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}