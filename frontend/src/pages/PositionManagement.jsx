import { useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { BriefcaseBusiness, History } from "lucide-react";

import PositionHistory from "./PositionHistory";
import PlantillaPositions from "./PlantillaPositions";

import "../styles/components/PositionManagement.css";

const SECTIONS = [
  { id: "history", label: "Position History", Icon: History },
  { id: "positions", label: "Position Management", Icon: BriefcaseBusiness },
];

export default function PositionManagement() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("section");
  const section = requested === "positions" ? "positions" : "history";

  const selectSection = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set("section", id);
    setSearchParams(next);
  };

  return (
    <>
      <Helmet>
        <title>Positions | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="pm-page">
        <header className="pm-header">
          <h1 className="pm-title">Positions</h1>
        </header>

        <nav className="pm-section-nav" aria-label="Plantilla management sections">
          {SECTIONS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`pm-section-btn${section === id ? " is-active" : ""}`}
              aria-current={section === id ? "page" : undefined}
              onClick={() => selectSection(id)}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>

        <div className="pm-panel">
          {section === "history" ? (
            <PositionHistory embedded title="Position History" />
          ) : (
            <PlantillaPositions />
          )}
        </div>
      </div>
    </>
  );
}
