import { useRef, useState } from "react";
import { ShieldOff, Trash2 } from "lucide-react";

import EmptyState from "./EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import SecurityPasscodeField from "./SecurityPasscodeField";
import { removeSuspension } from "../api/employeeApi";
import { showSuccess } from "../utils/toast";
import { philippineToday } from "../utils/contractExpiration";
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

    const todayKey = philippineToday();

    if (start > todayKey) {
      return "Upcoming";
    }

    if (todayKey <= end) {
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

                      <td>
                        <button
                          type="button"
                          className="suspension-history-delete-btn"
                          onClick={() => openDeleteConfirmation(item)}
                          disabled={deleting}
                          title="Delete Suspension Record"
                          aria-label={`Delete suspension record for ${item.start_date || ""}`}
                        >
                          <Trash2 size={15} />
                        </button>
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