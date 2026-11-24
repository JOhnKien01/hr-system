import { useRef, useState } from "react";
import { ShieldOff, Trash2 } from "lucide-react";

import EmptyState from "./EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import SecurityPasscodeField from "./SecurityPasscodeField";
import { removeSuspension } from "../api/employeeApi";
import { showSuccess } from "../utils/toast";
import {
  getSuspensionEnd,
  getSuspensionStart,
  getSuspensionStatus,
  isSuspensionRemoved,
  suspensionStatusClass,
} from "../utils/suspensionStatus";
import "../styles/components/Suspension.css";
import "../styles/components/ConfirmDialog.css";
import "../styles/components/SecurityPasscodeField.css";

export default function Suspension({
  suspensionHistory = [],
  formatDateValue,
  onDelete,
}) {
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

  const [suspensionToDelete, setSuspensionToDelete] = useState(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteInFlightRef = useRef(false);

  const openDeleteConfirmation = (item) => {
    setSuspensionToDelete(item);
    setDeletePassword("");
    setDeleteError("");
  };

  const closeDeleteConfirmation = () => {
    if (deleting) return;
    setSuspensionToDelete(null);
    setDeletePassword("");
    setDeleteError("");
  };

  const handleDelete = async () => {
    if (!suspensionToDelete || deleteInFlightRef.current) return;
    if (!deletePassword) {
      setDeleteError("Enter your current password to continue.");
      return;
    }

    deleteInFlightRef.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      await removeSuspension(suspensionToDelete.personnel_id, suspensionToDelete.suspension_id, deletePassword);
      if (onDelete) await onDelete(suspensionToDelete);
      setSuspensionToDelete(null);
      setDeletePassword("");
      setDeleteError("");
      showSuccess("Suspension history record deleted.", { key: "suspension" });
    } catch (err) {
      setDeleteError(err?.message || "Could not delete this suspension record. Please try again.");
      if (err?.status === 401) setDeletePassword("");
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
  // table and the Service Record table always agree on Upcoming / Ongoing /
  // Completed / Removed. No backend field is assumed beyond removed_at +
  // the start/end dates.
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

                  // Only a live DB suspension row can be removed here: a
                  // derived row belongs to the service history (no
                  // suspension_id) and an already removed row is archived in
                  // the ledger. Rendering the action for those would call the
                  // API with an id that does not exist.
                  const canDelete =
                    Boolean(item.suspension_id) && !isRemoved(item);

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
                        {canDelete ? (
                          <button
                            type="button"
                            className="suspension-history-delete-btn"
                            onClick={() => openDeleteConfirmation(item)}
                            disabled={deleting}
                            title="Delete Suspension Record"
                            aria-label={`Delete suspension record starting ${itemStartDate || "unknown date"}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        ) : (
                          <span
                            className="suspension-history-action-note"
                            title={
                              isRemoved(item)
                                ? "Removed suspensions stay in the history ledger."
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

      {suspensionToDelete && (
        <ConfirmDialog
          open
          title="Delete suspension record?"
          message={`This will permanently remove the suspension history record for ${suspensionToDelete.employee_name || "this employee"} starting ${suspensionToDelete.start_date || ""}${suspensionToDelete.end_date ? ` ending ${suspensionToDelete.end_date}` : ""}. This cannot be undone.`}
          subject={`Suspension ${suspensionToDelete.start_date || ""}`}
          confirmLabel="Delete Permanently"
          cancelLabel="Cancel"
          danger
          busy={deleting}
          onConfirm={handleDelete}
          onCancel={closeDeleteConfirmation}
        >
          <div className="confirm-field suspension-delete-field">
            <SecurityPasscodeField
              id="suspension-delete-password"
              label="Security Passcode"
              value={deletePassword}
              onChange={(value) => {
                setDeletePassword(value);
                setDeleteError("");
              }}
              error={deleteError}
              disabled={deleting}
              onEnter={handleDelete}
            />
          </div>
        </ConfirmDialog>
      )}

    </div>
  );
}