import DatePicker from "./DatePicker";
import "../styles/components/Suspension.css";

export default function Suspension({
  suspension,
  suspensionData,
  editing,
  onChange,
  formatDateValue,
  onEditToggle,
  hasSuspension,
  suspensionHistory = [],
  onRemove,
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

  /*
   * ----------------------------------------------------
   * GET LATEST SUSPENSION
   *
   * If history exists, use the newest record.
   * Otherwise use the current suspension.
   * ----------------------------------------------------
   */

  const latestSuspension =
    sortedHistory.length > 0
      ? sortedHistory[0]
      : suspension || {};

  const startDate = getStartDate(latestSuspension);
  const endDate = getEndDate(latestSuspension);
  const remarks = getRemarks(latestSuspension);

  /*
   * ----------------------------------------------------
   * STATUS
   * ----------------------------------------------------
   */

  const getSuspensionStatus = (item) => {
    const start = getStartDate(item);
    const end = getEndDate(item);

    if (!start) {
      return "No Record";
    }

    if (!end) {
      return "Ongoing";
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

      <div className="suspension-records-panel">

        {/* HEADER */}
        <div className="suspension-record-header">
          <div>
            <h3>Disciplinary Action Details</h3>
          </div>

          <div className="suspension-record-actions">
            {hasSuspension && onRemove && (
              <button
                type="button"
                className="suspension-remove-button"
                onClick={onRemove}
              >
                Remove Suspension
              </button>
            )}
            {onEditToggle && (
              <button
                type="button"
                className="suspension-action-button"
                onClick={onEditToggle}
              >
                {editing
                  ? "Cancel"
                  : hasSuspension
                  ? "Update Suspension"
                  : "Add Suspension"}
              </button>
            )}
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
              placeholder="Enter remarks..."
            />
          ) : (
            <p>
              {remarks || "No remarks recorded."}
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
          <div className="suspension-history-empty">
            <span>No suspension history.</span>
          </div>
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
                    <tr key={item.id || item.suspension_id || index}>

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

                      <td className="suspension-history-remarks">
                        {itemRemarks ||
                          "No remarks recorded."}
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