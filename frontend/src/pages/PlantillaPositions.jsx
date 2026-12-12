import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";

import EmptyState from "../components/ui/EmptyState";
import SearchBar from "../components/ui/SearchBar";
import FilterDropdown from "../components/ui/FilterDropdown";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import PositionCreateModal from "../components/position-history/PositionCreateModal";
import SecurityPasscodeConfirmDialog from "../components/auth/SecurityPasscodeConfirmDialog";
import { useAccount } from "../context/account";
import { deletePosition, getPositionHistory } from "../api/positionHistoryApi";
import { showSuccess } from "../utils/toast";
import {
  areaCodeKey,
  areaTypeKey,
  filterPlantillaPositions,
  sortPlantillaPositions,
} from "../utils/plantillaPositions";
import { nextSortConfig } from "../utils/tableSort";
import useDropdown from "../hooks/useDropdown";

import "../styles/pages/PositionHistory.css";
import "../styles/pages/ContractOfService.css";
import "../styles/components/ContractServiceToolbar.css";
import "../styles/components/EmployeeToolbar.css";
import "../styles/pages/PlantillaPositions.css";
import "../styles/pages/Employees.css";

// Layout of the advanced filter panel: one checkbox per filter, and the
// option list is shown only while that filter is checked (same as Employees).
const FILTER_GROUPS = [
  { title: "Organization", keys: ["operatingUnit"] },
  { title: "Position", keys: ["plantillaYear", "salaryGrade", "positionLevel"] },
  { title: "Assignment", keys: ["areaType", "areaCode", "placeAssignment"] },
];

const EMPTY_MODAL_DRAFT = {
  operatingUnit: "",
  plantillaYear: "",
  salaryGrade: "",
  positionLevel: "",
  areaType: "",
  areaCode: "",
  placeAssignment: "",
};

function SortHeader({ label, columnKey, sort, onSort, className = "" }) {
  const active = sort.key === columnKey;
  return (
    <th scope="col" className={className} aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className="ph-sort-header"
        onClick={() => onSort(columnKey)}
      >
        <span>{label}</span>
        {active && sort.direction === "asc" ? (
          <ArrowUp size={12} aria-hidden="true" />
        ) : active ? (
          <ArrowDown size={12} aria-hidden="true" />
        ) : null}
      </button>
    </th>
  );
}

export default function PlantillaPositions() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [salaryGrade, setSalaryGrade] = useState("");
  const [positionLevel, setPositionLevel] = useState("");
  const [plantillaYear, setPlantillaYear] = useState("");
  const [areaType, setAreaType] = useState("");
  const [areaCode, setAreaCode] = useState("");
  const [placeAssignment, setPlaceAssignment] = useState("");
  const [sort, setSort] = useState({ key: "itemNumber", direction: "asc" });
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const { account } = useAccount();
  // Creating a plantilla item is admin-only on the server too; the button is
  // simply not rendered for other roles.
  const isAdmin = account?.role === "admin";

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await getPositionHistory();
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load plantilla positions.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const rows = useMemo(() => data?.positions || [], [data]);
  const operatingUnits = data?.filters?.operatingUnits || [];
  const salaryGrades = useMemo(
    () =>
      [...new Set(rows.map((row) => row.salaryGrade).filter((value) => value !== null && value !== undefined))]
        .sort((a, b) => Number(a) - Number(b))
        .map((value) => ({ value: String(value), label: String(value) })),
    [rows],
  );

  const positionLevels = useMemo(
    () =>
      [...new Set(rows.map((row) => row.levelName).filter((value) => value !== null && value !== undefined && String(value).trim() !== ""))]
        .sort()
        .map((value) => ({ value: String(value), label: String(value) })),
    [rows],
  );

  const plantillaYears = useMemo(
    () =>
      [...new Set(rows.map((row) => row.plantillaYear).filter((value) => value !== null && value !== undefined && String(value).trim() !== ""))]
        .sort((a, b) => Number(a) - Number(b))
        .map((value) => ({ value: String(value), label: String(value) })),
    [rows],
  );

  const areaTypes = useMemo(
    () =>
      [...new Set(rows.map((row) => areaTypeKey(row)).filter(Boolean))]
        .sort()
        .map((value) => ({ value, label: value })),
    [rows],
  );

  const areaCodes = useMemo(
    () =>
      [...new Set(rows.map((row) => areaCodeKey(row)).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
        .map((value) => ({ value, label: value })),
    [rows],
  );

  const placeAssignments = useMemo(
    () =>
      [...new Set(rows.map((row) => row.placeName).filter(Boolean))]
        .sort()
        .map((value) => ({ value, label: value })),
    [rows],
  );

  const filtered = useMemo(
    () =>
      filterPlantillaPositions(rows, {
        search,
        operatingUnit,
        salaryGrade,
        positionLevel,
        plantillaYear,
        areaType,
        areaCode,
        placeAssignment,
      }),
    [rows, search, operatingUnit, salaryGrade, positionLevel, plantillaYear, areaType, areaCode, placeAssignment],
  );
  const sorted = useMemo(() => sortPlantillaPositions(filtered, sort), [filtered, sort]);
  const activeFilters = [
    search,
    operatingUnit,
    salaryGrade,
    positionLevel,
    plantillaYear,
    areaType,
    areaCode,
    placeAssignment,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch("");
    setOperatingUnit("");
    setSalaryGrade("");
    setPositionLevel("");
    setPlantillaYear("");
    setAreaType("");
    setAreaCode("");
    setPlaceAssignment("");
  };

  // =======================================================
  // ADVANCED FILTER PANEL
  // =======================================================

  const [advancedOpen, setAdvancedOpen] = useDropdown();
  const filtersBtnRef = useRef(null);
  const panelRef = useRef(null);
  const [panelStyle, setPanelStyle] = useState({});
  const [advancedSearch, setAdvancedSearch] = useState("");
  const [modalDraft, setModalDraft] = useState({ ...EMPTY_MODAL_DRAFT });
  const [enabledFilters, setEnabledFilters] = useState(new Set());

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

  // The panel edits a copy; nothing reaches the page until "Apply Filters".
  const openAdvanced = () => {
    const nextEnabled = new Set();
    const nextDraft = { ...EMPTY_MODAL_DRAFT };
    const current = {
      operatingUnit,
      plantillaYear,
      salaryGrade,
      positionLevel,
      areaType,
      areaCode,
      placeAssignment,
    };
    for (const key of Object.keys(EMPTY_MODAL_DRAFT)) {
      if (current[key]) {
        nextEnabled.add(key);
        nextDraft[key] = current[key];
      }
    }
    setEnabledFilters(nextEnabled);
    setModalDraft(nextDraft);
    setAdvancedSearch("");
    setAdvancedOpen(true);
  };

  const applyAdvanced = () => {
    const valueOf = (key) => (enabledFilters.has(key) ? modalDraft[key] : "");
    setOperatingUnit(valueOf("operatingUnit"));
    setPlantillaYear(valueOf("plantillaYear"));
    setSalaryGrade(valueOf("salaryGrade"));
    setPositionLevel(valueOf("positionLevel"));
    setAreaType(valueOf("areaType"));
    setAreaCode(valueOf("areaCode"));
    setPlaceAssignment(valueOf("placeAssignment"));
    setAdvancedOpen(false);
  };

  const resetAdvanced = () => {
    setEnabledFilters(new Set());
    setModalDraft({ ...EMPTY_MODAL_DRAFT });
  };

  const toggleFilter = (key, checked) => {
    setEnabledFilters((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
    if (!checked) setModalDraft((previous) => ({ ...previous, [key]: "" }));
  };

  // Each filter keeps one value, so a new tick in a group replaces the value.
  const toggleValue = (key, value) => {
    setModalDraft((previous) => ({ ...previous, [key]: previous[key] === value ? "" : value }));
  };

  const filterItems = {
    operatingUnit: { label: "Organizational Unit", options: operatingUnits },
    plantillaYear: { label: "Plantilla Year", options: plantillaYears },
    salaryGrade: { label: "Salary Grade", options: salaryGrades },
    positionLevel: { label: "Position Level", options: positionLevels },
    areaType: { label: "Area Type", options: areaTypes },
    areaCode: { label: "Area Code", options: areaCodes },
    placeAssignment: { label: "Place of Assignment", options: placeAssignments },
  };

  const advancedTerm = advancedSearch.trim().toLowerCase();
  const visibleFilterGroups = FILTER_GROUPS.map((group) => {
    const keys = group.keys.filter((key) => {
      if (!advancedTerm) return true;
      return (
        filterItems[key].label.toLowerCase().includes(advancedTerm) ||
        group.title.toLowerCase().includes(advancedTerm)
      );
    });
    if (keys.length === 0) return null;
    return { ...group, keys };
  }).filter(Boolean);

  // The server refuses to delete a row that employees, service records or
  // previous holders still reference; its message is shown in the dialog.
  const handleDelete = async (passcode) => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deletePosition(deleteTarget.plantillaId, passcode);
      showSuccess("Position deleted.", { key: "position-delete" });
      setDeleteTarget(null);
      setRefreshKey((key) => key + 1);
    } finally {
      setDeleting(false);
    }
  };

  const openDetail = (plantillaId) => {
    const url = `/positions/detail/${plantillaId}`;
    navigate(url, {
      state: {
        listUrl: `${location.pathname}${location.search || "?section=positions"}`,
        section: "positions",
      },
    });
  };

  return (
    <div className="ph-list-page plantilla-positions">
      <header className="ph-header">
        <div className="ph-heading">
          <h1 className="ph-title">Position Management</h1>
          <span className="contract-service-total-number">{rows.length}</span>
        </div>

        {isAdmin && (
          <button
            type="button"
            className="add-employee-btn"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={16} aria-hidden="true" />
            Add Position
          </button>
        )}
      </header>

      <div className="contract-service-toolbar-wrapper">
        <div className="contract-service-toolbar search-filter-row">
          <SearchBar
            className="search-bar--uppercase"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search plantilla item number or position title"
            ariaLabel="Search plantilla item number or position title"
          />

          <div className="contract-service-filter">
            <FilterDropdown
              label="Operating Unit"
              allLabel="All operating units"
              value={operatingUnit}
              onChange={setOperatingUnit}
              options={operatingUnits}
            />
          </div>

          <div className="contract-service-filter">
            <FilterDropdown
              label="Salary Grade"
              allLabel="All salary grades"
              value={salaryGrade}
              onChange={setSalaryGrade}
              options={salaryGrades}
            />
          </div>

          <div className="contract-service-filter">
            <FilterDropdown
              label="Position Level"
              allLabel="All position levels"
              value={positionLevel}
              onChange={setPositionLevel}
              options={positionLevels}
            />
          </div>

          {activeFilters > 0 && (
            <button type="button" className="employees-clear-all" onClick={clearFilters}>
              Clear all
            </button>
          )}

          <div className="employees-toolbar-actions">
            <button
              type="button"
              ref={filtersBtnRef}
              className={`employees-filters-btn${advancedOpen ? " active" : ""}`}
              onClick={() => (advancedOpen ? setAdvancedOpen(false) : openAdvanced())}
              aria-expanded={advancedOpen}
              aria-haspopup="dialog"
            >
              <span>Filters</span>
              {activeFilters > 0 && (
                <span className="employees-filters-count">{activeFilters}</span>
              )}
            </button>
          </div>
        </div>

        {advancedOpen && (
          <div
            ref={panelRef}
            className="employees-advanced-panel"
            role="dialog"
            aria-label="Filter positions"
            style={panelStyle}
          >
            <div className="employees-advanced-header">
              <h4>Filter positions</h4>
              <button
                type="button"
                className="employees-advanced-close"
                aria-label="Close advanced filters"
                onClick={() => setAdvancedOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <SearchBar
              placeholder="Search filters..."
              value={advancedSearch}
              onChange={(event) => setAdvancedSearch(event.target.value)}
            />

            <div className="employees-advanced-body">
              {visibleFilterGroups.map((group) => (
                <div className="employees-advanced-group" key={group.title}>
                  <div className="employees-advanced-group-title">{group.title}</div>
                  {group.keys.map((key) => {
                    const item = filterItems[key];
                    const isChecked = enabledFilters.has(key);
                    return (
                      <div className="employees-advanced-field" key={key}>
                        <label className="employees-advanced-checkbox-label">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(event) => toggleFilter(key, event.target.checked)}
                          />
                          <span>{item.label}</span>
                        </label>
                        {isChecked && (
                          <div className="employees-advanced-options">
                            {item.options.map((option) => (
                              <label key={option.value} className="employees-advanced-option">
                                <input
                                  type="checkbox"
                                  checked={modalDraft[key] === option.value}
                                  onChange={() => toggleValue(key, option.value)}
                                />
                                <span>{option.label}</span>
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

      {loading ? (
        <PageLoader message="Loading plantilla positions..." />
      ) : error ? (
        <LoadStateMessage variant="error" title="Couldn't load plantilla positions" detail={error} />
      ) : (
        <div className="ph-table-card">
          <div className="ph-table-scroll">
            <table className="ph-table">
              <colgroup>
                <col className="ph-col-no" />
                <col className="ph-col-item" />
                <col className="ph-col-title" />
                <col className="ph-col-grade" />
                <col className="ph-col-unit" />
                <col className="pp-col-level" />
                {isAdmin && <col className="ph-col-actions" />}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="ph-col-no">No.</th>
                  <SortHeader label="Plantilla Item Number" columnKey="itemNumber" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-item" />
                  <SortHeader label="Position Title" columnKey="positionTitle" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-title" />
                  <SortHeader label="Salary Grade" columnKey="salaryGrade" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-grade" />
                  <SortHeader label="Operating Unit" columnKey="operatingUnit" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-unit" />
                  <SortHeader label="Position Level" columnKey="levelName" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="pp-col-level" />
                  {isAdmin && (
                    <th scope="col" className="ph-col-actions">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>

              <tbody>
                {sorted.map((position, index) => (
                  <tr
                    key={position.plantillaId}
                    className="ph-row ph-row--clickable"
                    title="Click to view this plantilla record"
                    onClick={() => openDetail(position.plantillaId)}
                  >
                    <td className="ph-col-no">{index + 1}</td>
                    <td className="ph-item-number">
                      {position.itemNumber || <span className="ph-missing">Not available</span>}
                    </td>
                    <td className="ph-position-title">
                      <button type="button" className="ph-position-link">
                        {position.positionTitle}
                      </button>
                    </td>
                    <td className="ph-col-grade">
                      {position.salaryGrade !== null && position.salaryGrade !== undefined ? (
                        position.salaryGrade
                      ) : (
                        <span className="ph-missing">Not available</span>
                      )}
                    </td>
                    <td>{position.operatingUnit || <span className="ph-missing">Not recorded</span>}</td>
                    <td>{position.levelName || <span className="ph-missing">Not recorded</span>}</td>
                    {isAdmin && (
                      <td className="ph-col-actions">
                        <button
                          type="button"
                          className="ph-row-action"
                          title="Delete this plantilla item"
                          aria-label={`Delete plantilla item ${position.itemNumber || "without an item number"}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setDeleteTarget(position);
                          }}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}

                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="ph-empty-cell">
                      <EmptyState
                        title="No plantilla positions found"
                        description="Adjust the search or filters to see more plantilla records."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {createOpen && isAdmin && (
        <PositionCreateModal
          onClose={() => setCreateOpen(false)}
          onCreated={() => setRefreshKey((key) => key + 1)}
        />
      )}

      <SecurityPasscodeConfirmDialog
        open={Boolean(deleteTarget)}
        count={1}
        itemLabel="position"
        title="Delete plantilla position?"
        bodyText="This permanently removes the plantilla item. It is refused when an employee, service record or previous holder still references it, because those records keep the history."
        names={
          deleteTarget
            ? [`${deleteTarget.itemNumber || "No item number"} — ${deleteTarget.positionTitle}`]
            : []
        }
        namesLabel="Position"
        confirmLabel="Delete Position"
        busyLabel="Deleting…"
        busy={deleting}
        danger
        onConfirm={handleDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
