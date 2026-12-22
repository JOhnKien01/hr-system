import { useState, useRef, useEffect, useCallback, useLayoutEffect } from "react";
import { Filter, X } from "lucide-react";
import FilterDropdown from "../ui/FilterDropdown";
import SearchBar from "../ui/SearchBar";
import TagDot from "../tags/TagDot";
import useDropdown from "../../hooks/useDropdown";
import "../../styles/components/EmployeeToolbar.css";

const FILTER_GROUPS = [
  {
    title: "Organization",
    items: [
      { key: "operatingUnit", label: "Operating Unit", supported: true },
      { key: "placeOfAssignment", label: "Place of Assignment", supported: true },
    ],
  },
  {
    title: "Employment",
    items: [
      { key: "status", label: "Employment Status", supported: true },
    ],
  },
  {
    title: "Personal",
    items: [
      { key: "sex", label: "Sex", supported: true },
      { key: "civilStatus", label: "Civil Status", supported: true },
    ],
  },
  {
    title: "Records",
    items: [
      { key: "suspension", label: "Suspension", supported: true },
      { key: "serviceRecord", label: "Service Record Status", supported: true },
    ],
  },
];

const SUPPORTED_KEYS = ["operatingUnit", "placeOfAssignment", "status", "sex", "civilStatus", "suspension", "serviceRecord"];

const EMPTY_DRAFT = {
  operatingUnit: [],
  placeOfAssignment: [],
  status: [],
  sex: [],
  civilStatus: [],
  suspension: [],
  serviceRecord: [],
};

function toArray(v) {
  if (Array.isArray(v)) return v;
  return v ? [v] : [];
}

function singleValue(arr) {
  return Array.isArray(arr) && arr.length === 1 ? arr[0] : "";
}

export default function EmployeeToolbar({
  search,
  setSearch,
  operatingUnit,
  setOperatingUnit,
  status,
  setStatus,
  placeOfAssignment,
  setPlaceOfAssignment,
  sex,
  setSex,
  civilStatus,
  setCivilStatus,
  suspension,
  setSuspension,
  serviceRecord,
  setServiceRecord,
  tagFilter = [],
  setTagFilter = () => {},
  tagOptions = [],
  dateAdded = [],
  setDateAdded = () => {},
  operatingUnitOptions = [],
  statusOptions = [],
  placeOfAssignmentOptions = [],
}) {
  const ouArr = toArray(operatingUnit);
  const statusArr = toArray(status);
  const placeArr = toArray(placeOfAssignment);
  const sexArr = toArray(sex);
  const civilStatusArr = toArray(civilStatus);
  const suspArr = toArray(suspension);
  const srArr = toArray(serviceRecord);
  const tagArr = toArray(tagFilter).map(String);
  const tagLabel = (id) => {
    const found = tagOptions.find((tag) => String(tag.tag_id) === String(id));
    return found ? found.name : `Tag #${id}`;
  };

  const [advancedOpen, setAdvancedOpen] = useDropdown();
  const [advancedSearch, setAdvancedSearch] = useState("");
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT });
  const [enabledFilters, setEnabledFilters] = useState(new Set());
  const [panelStyle, setPanelStyle] = useState(null);

  const panelRef = useRef(null);
  const filtersBtnRef = useRef(null);

  const activeFilters = [
    search && { key: "search", label: `Search: ${search}`, clear: () => setSearch("") },
    ...ouArr.map((v) => ({
      key: `operatingUnit:${v}`,
      label: `Operating Unit: ${v}`,
      clear: () => setOperatingUnit((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...placeArr.map((v) => ({
      key: `placeOfAssignment:${v}`,
      label: `Place of Assignment: ${v}`,
      clear: () => setPlaceOfAssignment((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...sexArr.map((v) => ({
      key: `sex:${v}`,
      label: `Sex: ${v}`,
      clear: () => setSex((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...civilStatusArr.map((v) => ({
      key: `civilStatus:${v}`,
      label: `Civil Status: ${v}`,
      clear: () => setCivilStatus((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...statusArr.map((v) => ({
      key: `status:${v}`,
      label: `Status: ${v}`,
      clear: () => setStatus((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...suspArr.map((v) => ({
      key: `suspension:${v}`,
      label: `Suspension: ${v === "suspended" ? "Currently Suspended" : "Not Suspended"}`,
      clear: () => setSuspension((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...srArr.map((v) => ({
      key: `serviceRecord:${v}`,
      label: `Service Record: ${v === "with_service_record" ? "With Service Record" : "No Service Record Yet"}`,
      clear: () => setServiceRecord((prev) => (Array.isArray(prev) ? prev : (prev ? [prev] : [])).filter((x) => x !== v)),
    })),
    ...tagArr.map((v) => ({
      key: `tag:${v}`,
      label: `Tag: ${tagLabel(v)}`,
      clear: () => setTagFilter((prev) => toArray(prev).map(String).filter((x) => x !== v)),
    })),
    dateAdded.length > 0 && {
      key: "dateAdded",
      label: `Date Added: ${dateAdded.map((v) => (v === "newest" ? "Newest" : v === "oldest" ? "Oldest" : v.replace(/_/g, " "))).join(", ")}`,
      clear: () => setDateAdded([]),
    },
  ].filter(Boolean);

  const hasActiveFilters = activeFilters.length > 0;
  const totalFilterCount = activeFilters.length;

  function resetAll() {
    setSearch("");
    setOperatingUnit([]);
    setStatus([]);
    setPlaceOfAssignment([]);
    setSex([]);
    setCivilStatus([]);
    setSuspension([]);
    setServiceRecord([]);
    setTagFilter([]);
    setDateAdded([]);
  }

  function openAdvanced() {
    const nextEnabled = new Set();
    if (ouArr.length) nextEnabled.add("operatingUnit");
    if (placeArr.length) nextEnabled.add("placeOfAssignment");
    if (statusArr.length) nextEnabled.add("status");
    if (sexArr.length) nextEnabled.add("sex");
    if (civilStatusArr.length) nextEnabled.add("civilStatus");
    if (suspArr.length) nextEnabled.add("suspension");
    if (srArr.length) nextEnabled.add("serviceRecord");
    setEnabledFilters(nextEnabled);
    setDraft({
      operatingUnit: [...ouArr],
      placeOfAssignment: [...placeArr],
      status: [...statusArr],
      sex: [...sexArr],
      civilStatus: [...civilStatusArr],
      suspension: [...suspArr],
      serviceRecord: [...srArr],
    });
    setAdvancedSearch("");
    setAdvancedOpen(true);
  }

  function closeAdvanced() {
    setAdvancedOpen(false);
  }

  function applyAdvanced() {
    setOperatingUnit(enabledFilters.has("operatingUnit") ? [...draft.operatingUnit] : []);
    setPlaceOfAssignment(enabledFilters.has("placeOfAssignment") ? [...draft.placeOfAssignment] : []);
    setStatus(enabledFilters.has("status") ? [...draft.status] : []);
    setSex(enabledFilters.has("sex") ? [...draft.sex] : []);
    setCivilStatus(enabledFilters.has("civilStatus") ? [...draft.civilStatus] : []);
    setSuspension(enabledFilters.has("suspension") ? [...draft.suspension] : []);
    setServiceRecord(enabledFilters.has("serviceRecord") ? [...draft.serviceRecord] : []);
    setAdvancedOpen(false);
  }

  function resetAdvanced() {
    setEnabledFilters(new Set());
    setDraft({ ...EMPTY_DRAFT });
    // Tags are not part of the draft (they apply at once), so clear them here.
    setTagFilter([]);
  }

  function setDraftField(field, value) {
    setDraft((prev) => ({ ...prev, [field]: value }));
  }

  function toggleFilter(key, checked) {
    if (!SUPPORTED_KEYS.includes(key)) return;
    setEnabledFilters((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
    if (!checked) {
      setDraft((prev) => ({ ...prev, [key]: [] }));
    }
  }

  function toggleValue(key, value, checked) {
    setDraft((prev) => {
      const arr = Array.isArray(prev[key]) ? prev[key] : [];
      if (checked) {
        return { ...prev, [key]: arr.includes(value) ? arr : [...arr, value] };
      }
      return { ...prev, [key]: arr.filter((v) => v !== value) };
    });
  }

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

  useLayoutEffect(() => {
    if (!advancedOpen) {
      return;
    }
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

  useEffect(() => {
    if (!advancedOpen) return;
    function handleKey(e) {
      if (e.key === "Escape") setAdvancedOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [advancedOpen, setAdvancedOpen]);

  // Auto-apply the advanced filters as they change, the same way the
  // "Date Added" checkboxes do — no "Apply" step needed.
  useEffect(() => {
    if (!advancedOpen) return;
    setOperatingUnit(enabledFilters.has("operatingUnit") ? [...draft.operatingUnit] : []);
    setPlaceOfAssignment(enabledFilters.has("placeOfAssignment") ? [...draft.placeOfAssignment] : []);
    setStatus(enabledFilters.has("status") ? [...draft.status] : []);
    setSex(enabledFilters.has("sex") ? [...draft.sex] : []);
    setCivilStatus(enabledFilters.has("civilStatus") ? [...draft.civilStatus] : []);
    setSuspension(enabledFilters.has("suspension") ? [...draft.suspension] : []);
    setServiceRecord(enabledFilters.has("serviceRecord") ? [...draft.serviceRecord] : []);
  }, [advancedOpen, enabledFilters, draft]);

  const term = advancedSearch.trim().toLowerCase();
  const matches = (label) => !term || label.toLowerCase().includes(term);

  const filteredGroups = FILTER_GROUPS.map((group) => {
    const items = group.items.filter((item) => {
      if (!term) return true;
      return item.label.toLowerCase().includes(term) || group.title.toLowerCase().includes(term);
    });
    if (items.length === 0) return null;
    return { ...group, items };
  }).filter(Boolean);

  const ouOptions = operatingUnitOptions.map((o) => o.operating_unit_name);
  const placeOptions = placeOfAssignmentOptions.map((o) => o.place_name);
  const statusOpts = statusOptions.map((o) => o.employment_status_name);

  return (
    <div className="employees-toolbar-wrapper">
      {/* SINGLE HORIZONTAL TOOLBAR */}
      <div className="employees-toolbar employees-toolbar-unified search-filter-row">
        <SearchBar
          className="search-bar--uppercase"
          placeholder="Search by name or  plantilla item number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <FilterDropdown
          label="Operating Unit"
          value={singleValue(operatingUnit)}
          onChange={(v) => setOperatingUnit(v ? [v] : [])}
          options={operatingUnitOptions.map((option) => ({
            value: option.operating_unit_name,
            label: option.operating_unit_name,
          }))}
        />
        <FilterDropdown
          label="Employment Status"
          value={singleValue(status)}
          onChange={(v) => setStatus(v ? [v] : [])}
          options={statusOptions.map((option) => ({
            value: option.employment_status_name,
            label: option.employment_status_name,
          }))}
        />
        <FilterDropdown
          label="Sex"
          value={singleValue(sex)}
          onChange={(v) => setSex(v ? [v] : [])}
          options={[
            { value: "Male", label: "Male" },
            { value: "Female", label: "Female" },
          ]}
        />
        <FilterDropdown
          label="Suspension"
          allLabel="All Suspensions"
          value={singleValue(suspension)}
          onChange={(v) => setSuspension(v ? [v] : [])}
          options={[
            { value: "suspended", label: "Currently Suspended" },
            { value: "not_suspended", label: "Not Suspended" },
          ]}
        />

        <div className="employees-toolbar-actions">
          <button
            type="button"
            ref={filtersBtnRef}
            className={`employees-filters-btn${advancedOpen ? " active" : ""}`}
            onClick={() => (advancedOpen ? setAdvancedOpen(false) : openAdvanced())}
            aria-expanded={advancedOpen}
            aria-haspopup="dialog"
          >
            <Filter size={16} />
            <span>Filters</span>
            {totalFilterCount > 0 && (
              <span className="employees-filters-count">{totalFilterCount}</span>
            )}
          </button>
        </div>
      </div>

      {/* ACTIVE FILTER CHIPS */}
      {hasActiveFilters && (
        <div className="employees-active-chips">
          {activeFilters.map((f) => (
            <button type="button" key={f.key} className="employees-chip" onClick={f.clear}>
              {f.label}
              <span className="employees-chip-x">×</span>
            </button>
          ))}
          <button type="button" className="employees-clear-all" onClick={resetAll}>
            Clear all
          </button>
        </div>
      )}

      {/* FLOATING ADVANCED FILTERS POPOVER */}
      {advancedOpen && panelStyle && (
        <div
          className="employees-advanced-panel"
          ref={panelRef}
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
              onClick={closeAdvanced}
            >
              <X size={16} />
            </button>
          </div>

          <SearchBar
            placeholder="Search filters..."
            value={advancedSearch}
            onChange={(e) => setAdvancedSearch(e.target.value)}
          />

          <div className="employees-advanced-body">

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
                              const arr = toArray(prev).map(String);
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
                      onChange={(e) => {
                        if (e.target.checked) {
                          setDateAdded((prev) => [...prev, opt.value]);
                        } else {
                          setDateAdded((prev) => prev.filter((v) => v !== opt.value));
                        }
                      }}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
            {filteredGroups.map((group) => (
              <div className="employees-advanced-group" key={group.title}>
                <div className="employees-advanced-group-title">{group.title}</div>
                {group.items.map((item) => {
                  const supported = item.supported;
                  const isChecked = supported ? enabledFilters.has(item.key) : false;
                  return (
                    <div className={`employees-advanced-field ${!supported ? "employees-advanced-unsupported" : ""}`} key={item.key}>
                      <label className="employees-advanced-checkbox-label">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!supported}
                          onChange={(e) => toggleFilter(item.key, e.target.checked)}
                        />
                        <span>{item.label}</span>
                      </label>
                      {supported && isChecked && (
                        <div className="employees-advanced-options">
                          {item.key === "operatingUnit" && ouOptions.map((opt) => (
                            <label key={opt} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.operatingUnit.includes(opt)}
                                onChange={(e) => toggleValue("operatingUnit", opt, e.target.checked)}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                          {item.key === "placeOfAssignment" && (
                            <div className="employees-advanced-option-list">
                              {placeOptions.map((opt) => (
                                <label key={opt} className="employees-advanced-option">
                                  <input
                                    type="checkbox"
                                    checked={draft.placeOfAssignment.includes(opt)}
                                    onChange={(e) => toggleValue("placeOfAssignment", opt, e.target.checked)}
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          )}
                          {item.key === "status" && statusOpts.map((opt) => (
                            <label key={opt} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.status.includes(opt)}
                                onChange={(e) => toggleValue("status", opt, e.target.checked)}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                                                     {item.key === "sex" && ["Male", "Female"].map((opt) => (
                            <label key={opt} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.sex.includes(opt)}
                                onChange={(e) => toggleValue("sex", opt, e.target.checked)}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                          {item.key === "civilStatus" && ["Single", "Married", "Widowed", "Separated", "Divorced"].map((opt) => (
                            <label key={opt} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.civilStatus.includes(opt)}
                                onChange={(e) => toggleValue("civilStatus", opt, e.target.checked)}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}

                          {item.key === "suspension" && [
                            { value: "suspended", label: "Currently Suspended" },
                            { value: "not_suspended", label: "Not Suspended" },
                          ].map((opt) => (
                            <label key={opt.value} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.suspension.includes(opt.value)}
                                onChange={(e) => toggleValue("suspension", opt.value, e.target.checked)}
                              />
                              <span>{opt.label}</span>
                            </label>
                          ))}
                          {item.key === "serviceRecord" && [
                            { value: "with_service_record", label: "With Service Record" },
                            { value: "no_service_record", label: "No Service Record Yet" },
                          ].map((opt) => (
                            <label key={opt.value} className="employees-advanced-option">
                              <input
                                type="checkbox"
                                checked={draft.serviceRecord.includes(opt.value)}
                                onChange={(e) => toggleValue("serviceRecord", opt.value, e.target.checked)}
                              />
                              <span>{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="employees-advanced-footer">
            <button type="button" className="employees-advanced-reset" onClick={resetAdvanced}>
              Reset
            </button>
            <button type="button" className="employees-advanced-apply" onClick={applyAdvanced}>
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </div>
  );
}