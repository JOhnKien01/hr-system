import { useMemo, useState } from "react";

import OrganizationalUnitSidebar from "./OrganizationalUnitSidebar";
import OrganizationalUnitHeader from "./OrganizationalUnitHeader";
import OrganizationalUnitStats from "./OrganizationalUnitStats";
import PositionLevelBreakdown from "./PositionLevelBreakdown";
import PositionLevelDistribution from "./PositionLevelDistribution";
import PlantillaItemsTable from "./PlantillaItemsTable";
import {
  ALL_DATA_CODE,
  UNIT_SELECTIONS,
  findOrganizationalUnit,
  summarizePlantillaItems,
} from "../../data/organizationalUnitMockData";

import "../../styles/components/OrganizationalUnitDashboard.css";

// The whole module lives inside one card: organizational unit
// navigation on the left, the selected unit's overview on the
// right. Supplied totals and currently loaded records are reported
// separately; record-based summaries use only the loaded items.
// "All Data" is the first selection, the default view and combines every
// unit; the individual units keep their own data untouched.
export default function OrganizationalUnitDashboard() {
  const [selectedCode, setSelectedCode] = useState(ALL_DATA_CODE);
  const [unitSearch, setUnitSearch] = useState("");

  const selectedUnit = useMemo(
    () => findOrganizationalUnit(selectedCode),
    [selectedCode],
  );

  const summary = useMemo(
    () =>
      summarizePlantillaItems(selectedUnit, {
        // The combined view lists every position level, including those
        // whose records are not loaded yet, with zero counts.
        includeEmptyLevels: Boolean(selectedUnit.isAll),
      }),
    [selectedUnit],
  );

  return (
    <section
      className="ou-module"
      aria-label="Organizational unit and plantilla overview"
    >
      <div className="ou-module-card">
        <OrganizationalUnitSidebar
          units={UNIT_SELECTIONS}
          selectedCode={selectedUnit.code}
          onSelect={setSelectedCode}
          search={unitSearch}
          onSearchChange={setUnitSearch}
        />

        <div className="ou-main">
          <OrganizationalUnitHeader unit={selectedUnit} />
          <OrganizationalUnitStats summary={summary} />

          <div className="ou-analysis">
            <PositionLevelBreakdown summary={summary} />
            <PositionLevelDistribution summary={summary} />
          </div>

          <PlantillaItemsTable unit={selectedUnit} />
        </div>
      </div>
    </section>
  );
}
