import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
<<<<<<< HEAD
import { ArrowDown, ArrowUp } from "lucide-react";
=======
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

import EmptyState from "../components/ui/EmptyState";
import SearchBar from "../components/ui/SearchBar";
import FilterDropdown from "../components/ui/FilterDropdown";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
<<<<<<< HEAD
import { getPositionHistory } from "../api/positionHistoryApi";
=======
import PositionCreateModal from "../components/position-history/PositionCreateModal";
import SecurityPasscodeConfirmDialog from "../components/auth/SecurityPasscodeConfirmDialog";
import { useAccount } from "../context/account";
import { deletePosition, getPositionHistory } from "../api/positionHistoryApi";
import { showSuccess } from "../utils/toast";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
=======
import "../styles/pages/Employees.css";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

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
  const [sort, setSort] = useState({ key: "itemNumber", direction: "asc" });
<<<<<<< HEAD
  const navigate = useNavigate();
  const location = useLocation();
=======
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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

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
<<<<<<< HEAD
  }, []);
=======
  }, [refreshKey]);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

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

  const filtered = useMemo(
    () => filterPlantillaPositions(rows, { search, operatingUnit, salaryGrade, positionLevel }),
    [rows, search, operatingUnit, salaryGrade, positionLevel],
  );
  const sorted = useMemo(() => sortPlantillaPositions(filtered, sort), [filtered, sort]);
  const activeFilters = [search, operatingUnit, salaryGrade, positionLevel].filter(Boolean).length;

  const clearFilters = () => {
    setSearch("");
    setOperatingUnit("");
    setSalaryGrade("");
    setPositionLevel("");
  };

<<<<<<< HEAD
=======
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

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
=======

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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
=======
                {isAdmin && <col className="ph-col-actions" />}
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="ph-col-no">No.</th>
                  <SortHeader label="Plantilla Item Number" columnKey="itemNumber" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-item" />
                  <SortHeader label="Position Title" columnKey="positionTitle" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-title" />
                  <SortHeader label="Salary Grade" columnKey="salaryGrade" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-grade" />
                  <SortHeader label="Operating Unit" columnKey="operatingUnit" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="ph-col-unit" />
                  <SortHeader label="Position Level" columnKey="levelName" sort={sort} onSort={(key) => setSort((previous) => nextSortConfig(previous, key))} className="pp-col-level" />
<<<<<<< HEAD
=======
                  {isAdmin && (
                    <th scope="col" className="ph-col-actions">
                      Actions
                    </th>
                  )}
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
=======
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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
                  </tr>
                ))}

                {sorted.length === 0 && (
                  <tr>
<<<<<<< HEAD
                    <td colSpan={6} className="ph-empty-cell">
=======
                    <td colSpan={isAdmin ? 7 : 6} className="ph-empty-cell">
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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

<<<<<<< HEAD
=======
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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    </div>
  );
}
