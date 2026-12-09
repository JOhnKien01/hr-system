import "../../styles/components/HistoricalRecord.css";

const LABELS = {
  occupied: "Position Occupied",
  vacant: "Position Vacant",
  not_applicable: "Not Applicable",
  review_required: "Review Required",
  unavailable: "No Longer Available",
};

// Small status pill used by the Archive / Trash Bin tables and the historical
// comparison. Unknown statuses render nothing rather than guessing a meaning.
export default function PlantillaStatusBadge({ status, label, title }) {
  const value = status || "";
  const text = label || LABELS[value];
  if (!text) return null;

  return (
    <span
      className={`plantilla-status-badge plantilla-status-${value}`}
      title={title || undefined}
    >
      {text}
    </span>
  );
}
