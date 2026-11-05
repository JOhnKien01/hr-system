import { useMemo, useState } from "react";

import OrganizationalUnitSidebar from "./OrganizationalUnitSidebar";
import OrganizationalUnitHeader from "./OrganizationalUnitHeader";
import OrganizationalUnitStats from "./OrganizationalUnitStats";
import PositionLevelBreakdown from "./PositionLevelBreakdown";
import PositionLevelDistribution from "./PositionLevelDistribution";
import PlantillaItemsTable from "./PlantillaItemsTable";
import {
  ORGANIZATIONAL_UNITS,
  findOrganizationalUnit,
  summarizePlantillaItems,
} from "../../data/organizationalUnitMockData";

import "../../styles/components/OrganizationalUnitDashboard.css";

// The whole module lives inside one card: organizational unit
// navigation on the left, the selected unit's overview on the
// right. Supplied totals and currently loaded records are reported
// separately; record-based summaries use only the loaded items.
export default function OrganizationalUnitDashboard() {
  const [selectedCode, setSelectedCode] = useState(ORGANIZATIONAL_UNITS[0].code);
  const [unitSearch, setUnitSearch] = useState("");

  const selectedUnit = useMemo(
    () => findOrganizationalUnit(selectedCode),
    [selectedCode],
  );

  const summary = useMemo(
    () => summarizePlantillaItems(selectedUnit),
    [selectedUnit],
  );

  return (
    <section
      className="ou-module"
      aria-label="Organizational unit and plantilla overview"
    >
      <div className="ou-module-card">
        <OrganizationalUnitSidebar
          units={ORGANIZATIONAL_UNITS}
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
