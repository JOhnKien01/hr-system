import { Eye, Pencil, Trash2 } from "lucide-react";

import EmptyState from "../EmptyState";
import {
  formatServiceDate,
  holderInitials,
  isManualHolder,
} from "../../utils/positionHistory";

// Table view of the position holders. The Service Period group keeps its own
// header row (From / To) under a grouped, blue header cell; the scroll
// container and sticky headers live in PositionHistoryDetail.css.
export default function PositionHistoryTable({
  holders,
  onView,
  onEdit,
  onDelete,
  readOnly = false,
}) {
  const columnCount = readOnly ? 7 : 8;

  return (
    <div className="phd-table-scroll">
      <table className="phd-table">
        <colgroup>
          <col className="phd-col-no" />
          <col className="phd-col-holder" />
          <col className="phd-col-status" />
          <col className="phd-col-date" />
          <col className="phd-col-date" />
          <col className="phd-col-remarks" />
          <col className="phd-col-type" />
          {!readOnly && <col className="phd-col-actions" />}
        </colgroup>

        <thead>
          <tr className="phd-head-row">
            <th scope="col" rowSpan={2} className="phd-col-no phd-align-center">
              No.
            </th>
            <th scope="col" rowSpan={2}>
              Position Holder
            </th>
            <th scope="col" rowSpan={2}>
              Employment Status
            </th>
            <th scope="colgroup" colSpan={2} className="phd-period-head phd-period-group">
              Service Period
            </th>
            <th scope="col" rowSpan={2}>
              Remarks
            </th>
            <th scope="col" rowSpan={2}>
              Type
            </th>
            {!readOnly && (
              <th scope="col" rowSpan={2}>
                Actions
              </th>
            )}
          </tr>

          <tr className="phd-head-row phd-head-row-sub">
            <th scope="col" className="phd-period-head">
              From
            </th>
            <th scope="col" className="phd-period-head">
              To
            </th>
          </tr>
        </thead>

        <tbody>
          {holders.map((holder, index) => {
            const current = holder.type === "current";
            const editable = isManualHolder(holder);

            return (
              <tr key={holder.id} className={current ? "is-current" : ""}>
                <td className="phd-col-no phd-align-center">{index + 1}</td>

                <td>
                  <div className="phd-holder">
                    <span className="phd-avatar" aria-hidden="true">
                      {holderInitials(holder.fullName)}
                    </span>
                    <span className="phd-holder-text">
                      <span className="phd-holder-name">{holder.fullName}</span>
                      <span className="phd-holder-source">{holder.source}</span>
                    </span>
                  </div>
                </td>

                <td>
                  <span className="phd-emp-pill">{holder.employmentStatus}</span>
                </td>

                <td className="phd-date">
                  {formatServiceDate(holder.startDate) || "Not recorded"}
                </td>

                <td className="phd-date">
                  {holder.endDate ? formatServiceDate(holder.endDate) : "Present"}
                </td>

                <td className="phd-remarks">{holder.remarks || "—"}</td>

                <td>
                  <span
                    className={`phd-type-badge${current ? " is-current" : " is-previous"}`}
                  >
                    {current ? "Current" : "Previous"}
                  </span>
                </td>

                {!readOnly && (
                  <td>
                    <div className="phd-actions">
                      <button
                        type="button"
                        className="phd-icon-btn"
                        title="View holder"
                        aria-label={`View ${holder.fullName}`}
                        onClick={() => onView(holder)}
                      >
                        <Eye size={15} aria-hidden="true" />
                      </button>

                      {editable && (
                        <>
                          <button
                            type="button"
                            className="phd-icon-btn"
                            title="Edit holder"
                            aria-label={`Edit ${holder.fullName}`}
                            onClick={() => onEdit(holder)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="phd-icon-btn is-danger"
                            title="Delete holder"
                            aria-label={`Delete ${holder.fullName}`}
                            onClick={() => onDelete(holder)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}

          {holders.length === 0 && (
            <tr>
              <td colSpan={columnCount} className="phd-empty-cell">
                <EmptyState
                  title="No position holders recorded"
                  description={
                    readOnly
                      ? "No holder records are available for this plantilla item."
                      : "Add a previous position holder to start this history."
                  }
                />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
