import { AlertTriangle, GitCompareArrows } from "lucide-react";

import { formatInstantDate } from "../../utils/date";
import PlantillaStatusBadge from "../ui/PlantillaStatusBadge";
import "../../styles/components/HistoricalRecord.css";

const INDICATOR_LABELS = {
  unchanged: "Unchanged",
  changed: "Changed",
  no_longer_available: "No Longer Available",
  occupied: "Position Occupied",
  vacant: "Position Vacant",
  review_required: "Review Required",
  not_applicable: "Not Applicable",
};

function displayValue(row) {
  if (row.current === null || row.current === undefined || row.current === "") {
    return row.indicator === "no_longer_available"
      ? "Historical information unavailable."
      : "—";
  }
  if (row.key === "state_date") return formatInstantDate(row.current);
  return row.current;
}

function displayHistorical(row) {
  if (row.historical === null || row.historical === undefined || row.historical === "") {
    return "Historical information unavailable.";
  }
  if (row.key === "state_date") return formatInstantDate(row.historical);
  return row.historical;
}

// The "Historical Record Comparison" tab. Every row comes from the backend's
// historical endpoint: retained record values on the left, the current
// database on the right, and an explicit indicator for what it means.
export default function HistoricalRecordComparison({ data, loading = false }) {
  if (!data) {
    return (
      <div className="historical-comparison">
        <p className="historical-comparison-empty">
          {loading
            ? "Loading historical record comparison…"
            : "Historical information unavailable. The comparison could not be loaded."}
        </p>
      </div>
    );
  }

  const assignment = data.plantilla || {};
  const rows = Array.isArray(data.comparison) ? data.comparison : [];
  const warnings = Array.isArray(data.warnings) ? data.warnings : [];

  return (
    <div className="historical-comparison">
      <div className="historical-comparison-header">
        <span className="historical-comparison-icon" aria-hidden="true">
          <GitCompareArrows size={20} />
        </span>
        <div>
          <h2>Historical Record Comparison</h2>
          <p>
            Retained information for this {data.state === "trashed" ? "trashed" : "archived"}{" "}
            record, compared with the current database. Values are never inferred.
          </p>
        </div>
      </div>

      <div className="historical-comparison-summary">
        <div className="historical-summary-field">
          <span className="historical-summary-label">Former Plantilla Item</span>
          <span className="historical-summary-value">
            {data.historical?.plantilla_item_no ||
              "Historical information unavailable."}
          </span>
        </div>

        <div className="historical-summary-field">
          <span className="historical-summary-label">
            Current Status of Former Plantilla Item
          </span>
          <span className="historical-summary-value">
            <PlantillaStatusBadge
              status={assignment.status}
              label={assignment.label}
              title={assignment.reason}
            />
          </span>
        </div>

        <div className="historical-summary-field">
          <span className="historical-summary-label">
            Current Occupant of Former Plantilla Item
          </span>
          <span className="historical-summary-value">
            {assignment.status === "occupied"
              ? assignment.occupant?.full_name || "Occupant name unavailable"
              : assignment.status === "vacant"
                ? "No active occupant recorded"
                : assignment.status === "not_applicable"
                  ? "Not applicable"
                  : "Historical information unavailable."}
          </span>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="historical-comparison-warnings">
          {warnings.map((warning) => (
            <p key={warning} className="historical-warning">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{warning}</span>
            </p>
          ))}
        </div>
      )}

      <div className="historical-comparison-table-wrap">
        <table className="historical-comparison-table">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Historical Record</th>
              <th scope="col">Current Database</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td>{displayHistorical(row)}</td>
                <td>{displayValue(row)}</td>
                <td>
                  <span
                    className={`historical-indicator historical-indicator-${row.indicator}`}
                  >
                    {INDICATOR_LABELS[row.indicator] || "Review Required"}
                  </span>
                  {row.note && (
                    <span className="historical-indicator-note">{row.note}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="historical-comparison-footnote">
        An absent record is shown as “Historical information unavailable.” It is
        never treated as proof that a position is vacant.
      </p>
    </div>
  );
}
