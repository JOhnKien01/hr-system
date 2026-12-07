import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2 } from "lucide-react";

import OrganizationalUnitSidebar from "./OrganizationalUnitSidebar";
import OrganizationalUnitHeader from "./OrganizationalUnitHeader";
import OrganizationalUnitStats from "./OrganizationalUnitStats";
import PositionLevelBreakdown from "./PositionLevelBreakdown";
import PositionLevelDistribution from "./PositionLevelDistribution";
import PlantillaItemsTable from "./PlantillaItemsTable";
import LoadStateMessage from "../ui/LoadStateMessage";
import EmptyState from "../ui/EmptyState";
import { getOrganizationalUnitsOverview } from "../../api/employeeApi";
import { summarizePlantillaItems } from "../../utils/organizationalUnits";
import { useRegisterRefresh } from "../../context/RefreshContext";

import "../../styles/components/OrganizationalUnitDashboard.css";

// The whole module lives inside one card: organizational unit
// navigation on the left, the selected unit's overview on the
// right. Units, their plantilla items and occupancy come from
// GET /employees/organizational-units.
export default function OrganizationalUnitDashboard({ onViewChange }) {
  const [units, setUnits] = useState(null);
  const [error, setError] = useState(null);
  const [selectedCode, setSelectedCode] = useState("ALL");
  const [unitSearch, setUnitSearch] = useState("");

  const mountedRef = useRef(true);

  const loadUnits = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setUnits(null);
      setError(null);
    }

    try {
      const data = await getOrganizationalUnitsOverview();
      if (!mountedRef.current) return;
      const sourceUnits = Array.isArray(data?.units) ? data.units : [];
      // "All Data" is a frontend aggregation of every returned unit, so
      // the combined view stays database-derived without a second endpoint.
      const individualUnits = sourceUnits.filter(
        (unit) => unit?.code !== "ALL" && !unit?.isAll,
      );
      if (individualUnits.length === 0) {
        setUnits([]);
        return;
      }
      const allUnit = {
        code: "ALL",
        name: "All Organizational Units",
        headerLabel: "ORGANIZATIONAL UNITS",
        sidebarLabel: "All Data",
        sidebarSubtitle: "All Organizational Units Combined",
        isAll: true,
        totalPlantillaItems: individualUnits.reduce(
          (sum, unit) =>
            sum + (Array.isArray(unit?.plantillaItems) ? unit.plantillaItems.length : 0),
          0,
        ),
        plantillaItems: individualUnits.flatMap((unit) =>
          Array.isArray(unit?.plantillaItems) ? unit.plantillaItems : [],
        ),
      };
      setUnits([allUnit, ...individualUnits]);
      if (!silent) setError(null);
    } catch (err) {
      // A silent failure keeps the last known units and the current selection.
      if (!silent && mountedRef.current) {
        setError(err.message || "Could not load organizational units.");
      }
    }
  }, []);

  useEffect(() => {
    // StrictMode replays mount → cleanup → mount on the same instance, so the
    // guard must be re-armed here or the replayed load bails out forever.
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadUnits();
    return () => {
      mountedRef.current = false;
    };
  }, [loadUnits]);

  useRegisterRefresh(
    "organizational",
    useCallback(async () => {
      await loadUnits({ silent: true });
    }, [loadUnits]),
  );

  // The selection falls back to the first unit the API returned, so a
  // code that disappears (or an empty initial selection) never leaves the
  // overview blank.
  const selectedUnit = useMemo(() => {
    if (!units?.length) return null;
    return units.find((unit) => unit.code === selectedCode) ?? units[0];
  }, [units, selectedCode]);

  const summary = useMemo(
    () => (selectedUnit ? summarizePlantillaItems(selectedUnit) : null),
    [selectedUnit],
  );

  // The PDF export reads this snapshot: the selected unit, its stored counts
  // and the plantilla rows left by the table's own search/filters.
  useEffect(() => {
    if (!onViewChange) return;
    if (!selectedUnit || !summary) {
      onViewChange(null);
      return;
    }
    onViewChange({
      unit: {
        code: selectedUnit.code,
        name: selectedUnit.name,
        isAll: Boolean(selectedUnit.isAll),
        totalPlantillaItems: selectedUnit.totalPlantillaItems,
        recordCount: selectedUnit.plantillaItems.length,
      },
      summary,
      // The sidebar scrolls/searches; the report needs the whole dataset the
      // module loaded, not the rows currently in view.
      units: (units || []).map((unit) => ({
        code: unit.code,
        name: unit.name,
        listName: unit.sidebarSubtitle || unit.name,
        totalPlantillaItems: unit.totalPlantillaItems,
        isAll: Boolean(unit.isAll),
        // The export's unit picker needs every unit's own numbers and rows,
        // not only the one currently shown in the overview.
        items: unit.plantillaItems || [],
        summary:
          unit.code === selectedUnit.code
            ? summary
            : summarizePlantillaItems(unit),
      })),
    });
  }, [onViewChange, selectedUnit, summary, units]);

  return (
    <section
      className="ou-module"
      aria-label="Organizational unit and plantilla overview"
    >
      <div className="ou-module-card">
        {error ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load organizational units"
            detail={error}
          />
        ) : units === null ? (
          <LoadStateMessage
            variant="loading"
            title="Loading organizational units..."
            className="organizational-overview-loading"
          />
        ) : units.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No organizational units yet."
            description="Import the plantilla groupings to populate this overview."
            compact
          />
        ) : (
          <>
            <OrganizationalUnitSidebar
              units={units}
              selectedCode={selectedUnit.code}
              onSelect={setSelectedCode}
              search={unitSearch}
              onSearchChange={setUnitSearch}
            />

            <div className="ou-main">
              <div className="organizational-overview-header">
                <OrganizationalUnitHeader unit={selectedUnit} />
                <OrganizationalUnitStats summary={summary} />
              </div>

              <div className="ou-analysis">
                <PositionLevelBreakdown summary={summary} />
                <PositionLevelDistribution summary={summary} />
              </div>

              <PlantillaItemsTable unit={selectedUnit} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
