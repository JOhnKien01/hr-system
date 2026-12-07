import { useRef, useState } from "react";
import { Pencil, ShieldOff, Trash2 } from "lucide-react";

import EmptyState from "../ui/EmptyState";
import ServiceRecordAuthDialog from "../service-records/ServiceRecordAuthDialog";
import useServiceRecordAuth from "../../hooks/useServiceRecordAuth";
import usePermission from "../../hooks/usePermission";
import { clearDerivedSuspension, deleteSuspension, removeSuspension } from "../../api/employeeApi";
import { showError, showSuccess } from "../../utils/toast";
import {
  getSuspensionEnd,
  getSuspensionStart,
  getSuspensionStatus,
  isSuspensionRemoved,
  SUSPENSION_STATUS,
  suspensionStatusClass,
} from "../../utils/suspensionStatus";
import "../../styles/components/Suspension.css";

export default function Suspension({
  suspensionHistory = [],
  formatDateValue,
  onDelete,
  onEdit,
  readOnly = false,
}) {
  const canUpdateSuspensionPerm = usePermission("employees", "updateSuspension");
  const canCreateSuspensionPerm = usePermission("employees", "createSuspension");
  const canDeleteSuspensionPerm = usePermission("employees", "deleteSuspension");
  const canRemoveSuspensionPerm = usePermission("employees", "removeSuspension");
  /*
   * ----------------------------------------------------
   * GET DATE VALUES
   * ----------------------------------------------------
   */

  const getStartDate = getSuspensionStart;
  const getEndDate = getSuspensionEnd;

  const getRemarks = (item) =>
    item?.remarks ||
    item?.remark ||
    "";

  // Soft-removed records: stamped by the backend when a suspension is
  // removed from the profile. They stay in the history ledger (struck
  // through) but are never treated as the current suspension.
  const isRemoved = isSuspensionRemoved;

  /*
   * ----------------------------------------------------
   * SORT HISTORY
   *
   * Newest suspension is placed first.
   * ----------------------------------------------------
   */

  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();

  const [deleting, setDeleting] = useState(false);
  const deleteInFlightRef = useRef(false);

  const handleDelete = async (item) => {
    if (deleteInFlightRef.current) return;
    deleteInFlightRef.current = true;
    setDeleting(true);

    // The shared prompt mirrors the configured Application Lock: a 6-digit
    // PIN or an alphanumeric passcode. Verification is immediate feedback;
    // suspension writes stay session-gated as before.
    const isDerivedRow = !item.suspension_id && Boolean(item.service_record_id);
    const verified = await requireAuth(
      isDerivedRow
        ? "remove this suspension entry from the service record"
        : isRemoved(item)
          ? "permanently delete this suspension history record"
          : "remove this suspension from active records (it stays in history)",
    );
    if (!verified) {
      deleteInFlightRef.current = false;
      setDeleting(false);
      return;
    }

    try {
      // Derived rows belong to the Service Record: clear the suspension
      // marker instead of touching personnel_suspension.
      if (!item.suspension_id && item.service_record_id) {
        await clearDerivedSuspension(item.personnel_id, item.service_record_id);
      } else if (isRemoved(item)) {
        await deleteSuspension(item.personnel_id, item.suspension_id);
      } else {
        await removeSuspension(
          item.personnel_id,
          item.suspension_id,
          "Removed from Suspension Records",
        );
      }
      if (onDelete) await onDelete(item);
      const isDerivedRow = !item.suspension_id && Boolean(item.service_record_id);
      showSuccess(
        isDerivedRow
          ? "Suspension entry removed from the service record."
          : isRemoved(item)
            ? "Suspension history record deleted."
            : "Suspension removed from active records (kept in history).",
        { key: "suspension" },
      );
    } catch (err) {
      showError(
        err?.message ||
          (isRemoved(item)
            ? "Could not delete this suspension record. Please try again."
            : "Could not remove this suspension. Please try again."),
        { key: "suspension" },
      );
    } finally {
      deleteInFlightRef.current = false;
      setDeleting(false);
    }
  };

  const sortedHistory = [...suspensionHistory].sort((a, b) => {
    const dateA = new Date(getStartDate(a) || 0);
    const dateB = new Date(getStartDate(b) || 0);

    return dateB - dateA;
  });

  // Status is derived by the shared helper (utils/suspensionStatus) so this
  // table and the Service Record table always agree on Pending / Active /
  // Served / Lifted from the persisted status.
  const statusFor = (item) => getSuspensionStatus(item);

  return (
    <div className="suspension-records-wrapper">

      {/* ==================================================
          LATEST / RECENT SUSPENSION
          ================================================== */}

      {/* The suspension entry form is a fixed Light Mode surface, like the
          other Add forms; the history ledger below stays on the page theme. */}
      <div className="suspension-history-panel">

        <div className="suspension-history-header">
          <div>
            <h3>Suspension History</h3>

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
                  <th>Action</th>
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

                  const status = statusFor(item);

                  // Derived rows (no suspension_id) belong to the Service
                  // Record. They can be "claimed" into an owned suspension by
                  // editing them here: saving creates a suspension record that
                  // adopts the existing service-record row, so the band becomes
                  // editable and the appointment row stays untouched. Lifted
                  // rows stay read-only history.
                  const hasSuspensionId = Boolean(item.suspension_id);
                  const isDerived = !hasSuspensionId && Boolean(item.service_record_id);
                  const canEdit =
                    !readOnly &&
                    Boolean(onEdit) &&
                    (hasSuspensionId || isDerived) &&
                    status !== SUSPENSION_STATUS.LIFTED &&
                    (hasSuspensionId ? canUpdateSuspensionPerm : canCreateSuspensionPerm);
                  const canDelete = !readOnly && (hasSuspensionId || isDerived) &&
                    (isRemoved(item) ? canDeleteSuspensionPerm : canRemoveSuspensionPerm);

                  const rowKey = item.suspension_id
                    ? `suspension-${item.suspension_id}`
                    : item.service_record_id
                      ? `service-record-${item.service_record_id}`
                      : `row-${index}`;

                  return (
                    <tr
                      key={rowKey}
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
                          className={`suspension-status suspension-status-${suspensionStatusClass(
                            status,
                          )}`}
                        >
                          {status}
                        </span>
                      </td>

                      <td>
                        {canEdit || canDelete ? (
                          <div className="suspension-history-actions">
                            {canEdit && (
                              <button
                                type="button"
                                className="suspension-history-edit-btn"
                                onClick={async () => {
                                  const verified = await requireAuth("edit this suspension record");
                                  if (!verified) return;
                                  onEdit(item);
                                }}
                                title="Edit suspension"
                                aria-label={`Edit suspension record starting ${itemStartDate || "unknown date"}`}
                              >
                                <Pencil size={14} />
                              </button>
                            )}
                            {canDelete && (
                            <button
                              type="button"
                              className="suspension-history-delete-btn"
                              onClick={() => handleDelete(item)}
                              disabled={deleting}
                              title={
                                isRemoved(item)
                                  ? "Delete suspension history"
                                  : "Remove from active suspensions (kept in history)"
                              }
                              aria-label={
                                isRemoved(item)
                                  ? `Delete suspension history record starting ${itemStartDate || "unknown date"}`
                                  : `Remove suspension from active records starting ${itemStartDate || "unknown date"} (kept in history)`
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                            )}
                          </div>
                        ) : (
                          <span
                            className="suspension-history-action-note"
                            title={
                              readOnly
                                ? "Historical records are read-only."
                                : "This entry comes from the Service Record and is managed there."
                            }
                          >
                            —
                          </span>
                        )}
                      </td>

                    </tr>
                  );
                })}

              </tbody>

            </table>

          </div>

        )}

      </div>

      <ServiceRecordAuthDialog
        open={Boolean(authPrompt)}
        action={authPrompt?.action}
        onVerified={finishAuth}
        onCancel={() => finishAuth(null)}
      />

    </div>
  );
}