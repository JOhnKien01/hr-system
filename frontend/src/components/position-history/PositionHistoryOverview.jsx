import { BriefcaseBusiness, FileText, Layers, UserRound, Users } from "lucide-react";

// Compact horizontal summary of the plantilla item the history belongs to.
// Deliberately omits Date Created and any "Current Holder" badge.
export default function PositionHistoryOverview({ position }) {
  const occupied = String(position?.occupancy || "").toLowerCase() === "occupied";
  const currentHolderName =
    position?.currentEmployee?.fullName || position?.currentHolderName || null;

  return (
    <section className="phd-overview" aria-label="Plantilla position overview">
      <div className="phd-overview-main">
        <span className="phd-overview-icon" aria-hidden="true">
          <BriefcaseBusiness size={20} />
        </span>

        <div className="phd-overview-info">
          <span className="phd-overview-label">Plantilla Position</span>

          <div className="phd-overview-title-row">
            <h2 className="phd-overview-title">{position.positionTitle}</h2>
            <span className={`phd-occupancy${occupied ? "" : " is-vacant"}`}>
              {occupied ? "Occupied" : "Vacant"}
            </span>
          </div>

          <p className="phd-overview-meta">
            <span>{position.itemNumber}</span>
            <span className="phd-overview-sep" aria-hidden="true">
              |
            </span>
            <span>{position.officeAssignment}</span>
          </p>
          <div className="phd-overview-holder-card">
            <span className="phd-overview-holder-icon" aria-hidden="true">
              <UserRound size={16} />
            </span>
            <div className="phd-overview-holder-text">
              <span className="phd-overview-holder-label">Current Holder</span>
              <span className="phd-overview-holder-name">
                {currentHolderName || "Vacant"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <dl className="phd-overview-facts">
        <div className="phd-fact">
          <span className="phd-fact-icon" aria-hidden="true">
            <Layers size={18} />
          </span>
          <div className="phd-fact-text">
            <dt>Salary Grade</dt>
            <dd>{position.salaryGrade ?? "Not recorded"}</dd>
          </div>
        </div>

        <div className="phd-fact">
          <span className="phd-fact-icon" aria-hidden="true">
            <Users size={18} />
          </span>
          <div className="phd-fact-text">
            <dt>Employment Status</dt>
            <dd>{position.employmentStatus || "Not recorded"}</dd>
          </div>
        </div>

        <div className="phd-fact">
          <span className="phd-fact-icon" aria-hidden="true">
            <FileText size={18} />
          </span>
          <div className="phd-fact-text">
            <dt>Position Status</dt>
            <dd>{position.positionStatus || "Not recorded"}</dd>
          </div>
        </div>
      </dl>
    </section>
  );
}
