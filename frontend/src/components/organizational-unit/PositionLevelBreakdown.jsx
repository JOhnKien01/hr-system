import { formatRate } from "../../data/organizationalUnitMockData";

// Position-level table: all figures describe currently loaded records.
export default function PositionLevelBreakdown({ summary }) {
  return (
    <section className="ou-panel" aria-label="Loaded record breakdown by position level">
      <div className="ou-panel-head">
        <h4>Loaded Record Breakdown by Position Level</h4>
      </div>

      <div className="ou-breakdown-scroll">
        <table className="ou-breakdown">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Position Level</th>
              <th scope="col">Loaded</th>
              <th scope="col">Occupied Loaded</th>
              <th scope="col">Vacant Loaded</th>
              <th scope="col">Loaded Occupancy Rate</th>
            </tr>
          </thead>

          <tbody>
            {summary.levels.map((level) => (
              <tr key={level.code}>
                <td className="ou-code">{level.code}</td>
                <td>
                  <span className="ou-level-pill" data-level={level.code}>
                    {level.name}
                  </span>
                </td>
                <td>{level.total}</td>
                <td>{level.occupied}</td>
                <td>{level.vacant}</td>
                <td>{formatRate(level.occupancyRate)}</td>
              </tr>
            ))}

            <tr className="ou-total">
              <td aria-hidden="true" />
              <td>TOTAL</td>
              <td>{summary.loadedRecordCount}</td>
              <td>{summary.occupied}</td>
              <td>{summary.vacant}</td>
              <td>{formatRate(summary.occupancyRate)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
