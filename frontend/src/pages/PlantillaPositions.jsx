import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Eye, Pencil } from "lucide-react";

import EmptyState from "../components/EmptyState";
import SearchBar from "../components/SearchBar";
import FilterDropdown from "../components/FilterDropdown";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import { getPositionHistory } from "../api/positionHistoryApi";
import {
  filterPlantillaPositions,
  sortPlantillaPositions,
} from "../utils/plantillaPositions";
import { nextSortConfig } from "../utils/tableSort";

import "../styles/pages/PositionHistory.css";
import "../styles/pages/ContractOfService.css";
import "../styles/components/ContractServiceToolbar.css";
import "../styles/components/EmployeeToolbar.css";
import "../styles/pages/PlantillaPositions.css";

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
  const [sort, setSort] = useState({ key: "itemNumber", direction: "asc" });
  const navigate = useNavigate();
  const location = useLocation();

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
  }, []);

  const rows = useMemo(() => data?.positions || [], [data]);
  const operatingUnits = data?.filters?.operatingUnits || [];
  const salaryGrades = useMemo(
    () =>
      [...new Set(rows.map((row) => row.salaryGrade).filter((value) => value !== null && value !== undefined))]
        .sort((a, b) => Number(a) - Number(b))
        .map((value) => ({ value: String(value), label: String(value) })),
    [rows],
  );

  const filtered = useMemo(
    () => filterPlantillaPositions(rows, { search, operatingUnit, salaryGrade }),
    [rows, search, operatingUnit, salaryGrade],
  );
  const sorted = useMemo(() => sortPlantillaPositions(filtered, sort), [filtered, sort]);
  const activeFilters = [search, operatingUnit, salaryGrade].filter(Boolean).length;

  const clearFilters = () => {
    setSearch("");
    setOperatingUnit("");
    setSalaryGrade("");
  };

  const openDetail = (plantillaId, edit = false) => {
    const url = `/positions/detail/${plantillaId}${edit ? "?edit=1" : ""}`;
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

          {activeFilters > 0 && (
            <button type="button" className="employees-clear-all" onClick={clearFilters}>
              Clear all ({activeFilters})
            </button>
          )}
        </div>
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
                <col className="ph-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="ph-col-no">No.</th>
                  <SortHeader label="Plantilla Item Number" columnKey="itemNumber" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-item" />
                  <SortHeader label="Position Title" columnKey="positionTitle" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-title" />
                  <SortHeader label="Salary Grade" columnKey="salaryGrade" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-grade" />
                  <SortHeader label="Operating Unit" columnKey="operatingUnit" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-unit" />
                  <SortHeader label="Position Level" columnKey="levelName" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="pp-col-level" />
                  <th scope="col" className="ph-col-actions">Actions</th>
                </tr>
              </thead>

              <tbody>
                {sorted.map((position, index) => (
                  <tr key={position.plantillaId} className="ph-row">
                    <td className="ph-col-no">{index + 1}</td>
                    <td className="ph-item-number">
                      {position.itemNumber || <span className="ph-missing">Not available</span>}
                    </td>
                    <td className="ph-position-title">{position.positionTitle}</td>
                    <td className="ph-col-grade">
                      {position.salaryGrade !== null && position.salaryGrade !== undefined ? (
                        position.salaryGrade
                      ) : (
                        <span className="ph-missing">Not available</span>
                      )}
                    </td>
                    <td>{position.operatingUnit || <span className="ph-missing">Not recorded</span>}</td>
                    <td>{position.levelName || <span className="ph-missing">Not recorded</span>}</td>
                    <td className="ph-col-actions">
                      <div className="ph-row-actions">
                        <button
                          type="button"
                          className="ph-action-btn"
                          aria-label={`View ${position.positionTitle}`}
                          title="View plantilla details"
                          onClick={() => openDetail(position.plantillaId)}
                        >
                          <Eye size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="ph-action-btn"
                          aria-label={`Edit ${position.positionTitle}`}
                          title="Edit plantilla record"
                          onClick={() => openDetail(position.plantillaId, true)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={7} className="ph-empty-cell">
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

    </div>
  );
}
