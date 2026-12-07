import { formatInstantDate } from "../../utils/date";
import PlantillaStatusBadge from "./PlantillaStatusBadge";

// One Previous Assignment cell: the archive/trash date on its own line and
// the plantilla status badge underneath. A column flex layout (not absolute
// positioning) keeps the two from ever overlapping.
export default function PreviousAssignmentCell({
  date,
  dateLabel = "Date archived",
  status,
  label,
  reason,
}) {
  const dateText = date ? formatInstantDate(date) || "Date unavailable" : "Date unavailable";

  return (
    <div className="previous-assignment-cell">
      <span
        className="previous-assignment-date"
        title={`${dateLabel}: ${dateText}`}
      >
        {dateText}
      </span>

      <PlantillaStatusBadge status={status} label={label} title={reason} />
    </div>
  );
}
