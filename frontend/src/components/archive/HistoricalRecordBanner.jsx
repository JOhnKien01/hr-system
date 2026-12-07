import { Archive, Trash2 } from "lucide-react";

import { formatInstantDate } from "../../utils/date";
import "../../styles/components/HistoricalRecord.css";

const COPY = {
  archived: {
    title: "ARCHIVED PERSONNEL",
    body:
      "This is a historical employee record. The information shown reflects the employee's previously recorded details and may differ from current personnel records.",
  },
  trashed: {
    title: "TRASHED PERSONNEL",
    body:
      "This employee record has been moved to the Trash Bin. You are viewing historical information.",
  },
};

// Shown only when the profile is loading an archived or trashed record; active
// profiles never render this banner.
export default function HistoricalRecordBanner({ state, stateAt, stateActor }) {
  const copy = COPY[state];
  if (!copy) return null;

  const Icon = state === "trashed" ? Trash2 : Archive;
  const stateDate = formatInstantDate(stateAt);

  return (
    <section
      className={`historical-banner historical-banner-${state}`}
      role="status"
      aria-live="polite"
    >
      <span className="historical-banner-icon" aria-hidden="true">
        <Icon size={22} />
      </span>

      <div className="historical-banner-content">
        <h2 className="historical-banner-title">{copy.title}</h2>
        <p className="historical-banner-body">{copy.body}</p>

        <p className="historical-banner-meta">
          <span>
            <strong>{state === "trashed" ? "Date moved to Trash Bin:" : "Date archived:"}</strong>{" "}
            {stateDate || "Not recorded"}
          </span>
          <span className="historical-banner-meta-sep" aria-hidden="true">
            ·
          </span>
          <span>
            <strong>Performed by:</strong> {stateActor || "Not recorded"}
          </span>
        </p>
      </div>
    </section>
  );
}
