import { ShieldOff } from "lucide-react";

import DatePicker from "./DatePicker";
import EmptyState from "./EmptyState";
import "../styles/components/Suspension.css";

export default function Suspension({
  suspension,
  suspensionData,
  editing,
  saving = false,
  onChange,
  formatDateValue,
  onEditToggle,
  onConfirm,
  hasSuspension,
  suspensionHistory = [],
  onRemove,
  // Archived/trashed profiles display the stored suspension ledger only.
  readOnly = false,
}) {
  /*
   * ----------------------------------------------------
   * GET DATE VALUES
   * ----------------------------------------------------
   */

  const getStartDate = (item) =>
    item?.start_date ||
    item?.startDate ||
    item?.from_date ||
    item?.fromDate ||
    "";

  const getEndDate = (item) =>
    item?.end_date ||
    item?.endDate ||
    item?.to_date ||
    item?.toDate ||
    "";

  const getRemarks = (item) =>
    item?.remarks ||
    item?.remark ||
    "";

  // Soft-removed records: stamped by the backend when a suspension is
  // removed from the profile. They stay in the history ledger (struck
  // through) but are never treated as the current suspension.
  const isRemoved = (item) => Boolean(item?.removed_at);

  /*
   * ----------------------------------------------------
   * SORT HISTORY
   *
   * Newest suspension is placed first.
   * ----------------------------------------------------
   */

  const sortedHistory = [...suspensionHistory].sort((a, b) => {
    const dateA = new Date(getStartDate(a) || 0);
    const dateB = new Date(getStartDate(b) || 0);

    return dateB - dateA;
  });

  // Latest ACTIVE *edit* record drives the details panel — soft-removed and
  // service-history-derived rows are history-only (they have no suspension_id,
  // so they cannot be edited or removed from this module). When nothing is
  // editable, the panel shows the empty state.
  const activeHistory = sortedHistory.filter(
    (item) => !isRemoved(item) && item.suspension_id,
  );

  const latestSuspension =
    activeHistory.length > 0 ? activeHistory[0] : suspension || {};

  const startDate = getStartDate(latestSuspension);
  const endDate = getEndDate(latestSuspension);
  const remarks = getRemarks(latestSuspension);

  /*
   * ----------------------------------------------------
   * STATUS
   * ----------------------------------------------------
   */

  const getSuspensionStatus = (item) => {
    if (isRemoved(item)) return "Removed";

    const start = getStartDate(item);
    const end = getEndDate(item);

    if (!start) {
      return "No Record";
    }

    if (!end) {
      return "Ongoing";
    }

    // Local today as YYYY-MM-DD; backend dates are also plain YYYY-MM-DD
    // strings, so a lexicographic comparison is exact (no timezone drift).
    const todayKey = new Date().toLocaleDateString("en-CA");

    if (start > todayKey) {
      return "Scheduled";
    }

    const today = new Date();
    const endDateValue = new Date(end);

    if (endDateValue >= today) {
      return "Ongoing";
    }

    return "Completed";
  };

  return (
    <div className="suspension-records-wrapper">

      {/* ==================================================
          LATEST / RECENT SUSPENSION
          ================================================== */}

      {/* The suspension entry form is a fixed Light Mode surface, like the
          other Add forms; the history ledger below stays on the page theme. */}
      <div
        className={
          "suspension-records-panel" +
          (editing ? " force-light-theme" : "")
        }
      >

        {/* HEADER */}
        <div className="suspension-record-header">
          <div>
            <h3>Disciplinary Action Details</h3>
          </div>

          <div className="suspension-record-actions">
            {readOnly && (
              <span className="suspension-readonly-note">
                Read-only historical record
              </span>
            )}
            {!readOnly && hasSuspension && onRemove && !editing && (
              <button
                type="button"
                className="suspension-remove-button"
                onClick={onRemove}
              >
                Remove Suspension
              </button>
            )}
            {!readOnly && (editing && onConfirm ? (
              <>
                <button
                  type="button"
                  className="suspension-action-button"
                  onClick={onConfirm}
                  disabled={saving}
                >
                  {saving ? "Saving…" : "Save Changes"}
                </button>
                <button
                  type="button"
                  className="suspension-cancel-button"
                  onClick={onEditToggle}
                  disabled={saving}
                >
                  Cancel
                </button>
              </>
            ) : (
              onEditToggle && (
                <button
                  type="button"
                  className="suspension-action-button"
                  onClick={onEditToggle}
                >
                  {hasSuspension ? "Update Suspension" : "Add Suspension"}
                </button>
              )
            ))}
          </div>
        </div>

        {/* ==================================================
            START DATE + END DATE
            ================================================== */}

        <div className="suspension-record-grid">

          {/* START DATE */}
          <div className="suspension-field-card">

            <span className="suspension-field-label">
              Start Date
            </span>

            {editing ? (
              <DatePicker
                type="date"
                value={suspensionData?.start_date || ""}
                onChange={(event) =>
                  onChange(
                    "start_date",
                    event.target.value
                  )
                }
              />
            ) : (
              <strong>
                {formatDateValue(startDate)}
              </strong>
            )}

          </div>

          {/* END DATE */}
          <div className="suspension-field-card">

            <span className="suspension-field-label">
              End Date
            </span>

            {editing ? (
              <DatePicker
                type="date"
                value={suspensionData?.end_date || ""}
                onChange={(event) =>
                  onChange(
                    "end_date",
                    event.target.value
                  )
                }
              />
            ) : (
              <strong>
                {formatDateValue(endDate)}
              </strong>
            )}

          </div>

        </div>

        {/* ==================================================
            REMARKS
            ================================================== */}

        <div className="suspension-remarks-card">

          <span className="suspension-field-label">
            Remarks
          </span>

          {editing ? (
            <textarea
              className="suspension-remarks-input"
              value={suspensionData?.remarks || ""}
              onChange={(event) =>
                onChange(
                  "remarks",
                  event.target.value
                )
              }
              rows={4}
              maxLength={255}
              placeholder="Enter remarks..."
            />
          ) : (
            <p>
              {remarks || "No suspension on record."}
            </p>
          )}

        </div>

      </div>


      {/* ==================================================
          SUSPENSION HISTORY
          ================================================== */}

      <div className="suspension-history-panel">

        <div className="suspension-history-header">
          <div>
            <h3>Suspension History</h3>
            <p>
              Previous disciplinary actions and suspension records.
            </p>
          </div>

          <span className="suspension-history-count">
            {suspensionHistory.length}{" "}
            {suspensionHistory.length === 1
              ? "Record"
              : "Records"}
          </span>
        </div>


        {/* ==================================================
            NO HISTORY
            ================================================== */}

        {suspensionHistory.length === 0 ? (
          <EmptyState
            icon={ShieldOff}
            title="No suspension history."
            compact
          />
        ) : (

          /* ==================================================
             HISTORY TABLE
             ================================================== */

          <div className="suspension-history-table-wrapper">

            <table className="suspension-history-table">

              <thead>
                <tr>
                  <th>No.</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Remarks</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>

                {sortedHistory.map((item, index) => {

                  const itemStartDate =
                    getStartDate(item);

                  const itemEndDate =
                    getEndDate(item);

                  const itemRemarks =
                    getRemarks(item);

                  const status =
                    getSuspensionStatus(item);

                  return (
                    <tr
                      key={item.id || item.suspension_id || index}
                      className={isRemoved(item) ? "suspension-history-row-removed" : ""}
                    >

                      <td>
                        {index + 1}
                      </td>

                      <td>
                        {formatDateValue(
                          itemStartDate
                        )}
                      </td>

                      <td>
                        {formatDateValue(
                          itemEndDate
                        )}
                      </td>

                      <td
                        className="suspension-history-remarks"
                      >
                        {itemRemarks ||
                          "No remarks recorded."}
                        {!item.suspension_id && (
                          <span className="suspension-history-derived">
                            {" "}
                            (from service record)
                          </span>
                        )}
                      </td>

                      <td>
                        <span
                          className={`suspension-status suspension-status-${status
                            .toLowerCase()
                            .replace(/\s+/g, "-")}`}
                        >
                          {status}
                        </span>
                      </td>

                    </tr>
                  );
                })}

              </tbody>

            </table>

          </div>

        )}

      </div>

    </div>
  );
}