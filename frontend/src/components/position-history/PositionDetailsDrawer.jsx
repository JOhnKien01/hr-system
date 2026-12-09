import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ExternalLink, History, UserRound, X } from "lucide-react";

import LoadStateMessage from "../ui/LoadStateMessage";
import PositionHistoryTable from "./PositionHistoryTable";
import { getPositionHistoryDetail } from "../../api/positionHistoryApi";
import { mapHoldersForDisplay, mapPositionForDisplay } from "../../utils/positionHistoryAdapter";
import { formatServiceDate } from "../../utils/positionHistory";

import "../../styles/pages/PositionHistoryDetail.css";
import "../../styles/components/PositionDetailsDrawer.css";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "assignment", label: "Assignment" },
  { id: "history", label: "History" },
];

function DetailItem({ label, children }) {
  return (
    <div className="pm-detail-item">
      <dt>{label}</dt>
      <dd>{children || "Not recorded"}</dd>
    </div>
  );
}

export default function PositionDetailsDrawer({ position, onClose }) {
  const plantillaId = position?.plantillaId;
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("overview");

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await getPositionHistoryDetail(plantillaId);
        if (!cancelled) setDetail(result);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load position details.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (plantillaId !== undefined && plantillaId !== null) load();
    return () => {
      cancelled = true;
    };
  }, [plantillaId]);

  const current = detail?.position || {};
  const displayPosition = mapPositionForDisplay(current);
  const holders = mapHoldersForDisplay(detail?.holders || [], current);

  return createPortal(
    <div
      className="pm-drawer-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="pm-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pm-drawer-title"
      >
        <header className="pm-drawer-head">
          <div>
            <p className="pm-drawer-eyebrow">Plantilla Item {position?.itemNumber || "—"}</p>
            <h2 id="pm-drawer-title">{position?.positionTitle || "Position Details"}</h2>
          </div>
          <button
            type="button"
            className="pm-drawer-close"
            aria-label="Close position details"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <nav className="pm-drawer-tabs" aria-label="Position detail sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pm-drawer-tab${tab === item.id ? " is-active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="pm-drawer-body">
          {loading ? (
            <LoadStateMessage variant="loading" title="Loading position details..." />
          ) : error ? (
            <LoadStateMessage variant="error" title="Couldn't load position details" detail={error} />
          ) : (
            <>
              {tab === "overview" && (
                <section className="pm-drawer-section" aria-label="Position overview">
                  <dl className="pm-detail-grid">
                    <DetailItem label="Position Title">{displayPosition.positionTitle}</DetailItem>
                    <DetailItem label="Plantilla Item Number">{displayPosition.itemNumber}</DetailItem>
                    <DetailItem label="Salary Grade">{displayPosition.salaryGrade}</DetailItem>
                    <DetailItem label="Operating Unit">{displayPosition.operatingUnit}</DetailItem>
                    <DetailItem label="Place of Assignment">{displayPosition.placeName}</DetailItem>
                    <DetailItem label="Position Status">{displayPosition.positionStatus}</DetailItem>
                  </dl>
                  <p className="pm-drawer-note">
                    Plantilla details are read-only in this view. Direct edits are available
                    from the Position Management section; employee and service-record changes
                    stay in the employee record.
                  </p>
                </section>
              )}

              {tab === "assignment" && (
                <section className="pm-drawer-section" aria-label="Employee assignment">
                  <dl className="pm-detail-grid">
                    <DetailItem label="Current Employee">
                      {current.currentEmployee?.personnelId ? (
                        <Link
                          to={`/employee/${current.currentEmployee.personnelId}`}
                          onClick={onClose}
                        >
                          {current.currentEmployee.fullName}
                        </Link>
                      ) : (
                        current.currentEmployee?.fullName
                      )}
                    </DetailItem>
                    <DetailItem label="Assignment Status">
                      {current.assignmentStatus || "Not recorded"}
                    </DetailItem>
                    <DetailItem label="Date Assigned">
                      {formatServiceDate(current.dateAssigned)}
                    </DetailItem>
                    <DetailItem label="Position Status">{current.positionStatus}</DetailItem>
                  </dl>
                  <p className="pm-drawer-note">
                    Employee assignment is managed from the employee record. This module reads
                    the current assignment and does not offer a separate assignment endpoint.
                  </p>
                  {current.currentEmployee?.personnelId && (
                    <Link
                      className="pm-drawer-link"
                      to={`/employee/${current.currentEmployee.personnelId}`}
                      onClick={onClose}
                    >
                      <UserRound size={15} aria-hidden="true" />
                      Open employee record
                      <ExternalLink size={14} aria-hidden="true" />
                    </Link>
                  )}
                </section>
              )}

              {tab === "history" && (
                <section className="pm-drawer-section" aria-label="Position history">
                  <div className="pm-drawer-section-head">
                    <History size={16} aria-hidden="true" />
                    <span>{detail?.counts?.totalHolders ?? holders.length} recorded holder(s)</span>
                  </div>
                  <PositionHistoryTable holders={holders} readOnly />
                  <Link
                    className="pm-drawer-link"
                    to={`/position-history/${plantillaId}`}
                    onClick={onClose}
                  >
                    Open full history page
                    <ExternalLink size={14} aria-hidden="true" />
                  </Link>
                </section>
              )}
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
