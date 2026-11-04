import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, X } from "lucide-react";

import ConfirmDialog from "./ConfirmDialog";
import SelectDropdown from "./SelectDropdown";
import { decideContractRenewal } from "../api/contractApi";
import {
  CONTRACT_ACTION_OPTIONS,
  CONTRACT_DECISION,
  CONTRACT_TYPE_OPTIONS,
  DEFAULT_SEPARATION_REASON,
  SEPARATION_REASON_OPTIONS,
  buildDecisionPayload,
  dateOnly,
  decisionConfirm,
  defaultRenewalDates,
  validateDoNotRenew,
  validateRenewal,
} from "../utils/contractDecision";
import { formatDisplayDate } from "../utils/date";
import { showError, showSuccess } from "../utils/toast";

import "../styles/components/ManageContractModal.css";

// =========================================================
// MANAGE CONTRACT
//
// The profile's contract decision dialog, laid out like the
// Promote Employee form: a header with the employee, numbered
// section cards, and a fixed footer. Two mutually exclusive
// outcomes:
//
//   Renew Contract  → new start / end dates (+ contract type). The current term
//                     is closed and kept in Contract History; the renewed term
//                     is saved as a NEW history record.
//   Do Not Renew    → reason for separation. The effective separation date is
//                     the current Philippine date (filled in by the server),
//                     and the record is archived immediately through the same
//                     archive workflow as the Archive button, so it is
//                     preserved but leaves the active contract list.
//
// Nothing is written until the user confirms in the shared ConfirmDialog.
// onComplete(decision) then tells the profile what to do: reload itself for a
// renewal, or open the Archive after a non-renewal (the record is archived
// immediately).
// =========================================================

// Backend field names → this form's field names, so a server validation
// failure lands under the right input.
const SERVER_FIELD_MAP = {
  engagement_date: "contractStart",
  separation_date: "contractEnd",
  separation_cause: "reason",
  employment_status_name: "employmentStatusName",
};

export default function ManageContractModal({ employee, onClose, onComplete }) {
  const currentStart = dateOnly(employee?.engagement_date);
  const currentEnd = dateOnly(employee?.separation_date);
  const suggested = defaultRenewalDates({
    contractStart: currentStart,
    contractEnd: currentEnd,
  });

  const [decision, setDecision] = useState(CONTRACT_DECISION.RENEW);

  const [renewValues, setRenewValues] = useState({
    contractStart: suggested.contractStart,
    contractEnd: suggested.contractEnd,
    employmentStatusName:
      employee?.employment_status_name || "Contract of Service",
  });

  // A contract that simply ran out is the common case, so the reason starts on
  // "Did Not Renew" — the same value the automatic expiry handler records.
  const [nonRenewValues, setNonRenewValues] = useState({
    reason: DEFAULT_SEPARATION_REASON,
  });

  const [errors, setErrors] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const fullName =
    employee?.full_name ||
    [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") ||
    "This employee";

  const contractType =
    employee?.employment_status_name || "Contract of Service";

  const positionTitle =
    employee?.position || employee?.position_title || employee?.position_name || "";

  const isRenew = decision === CONTRACT_DECISION.RENEW;
  const values = isRenew ? renewValues : nonRenewValues;

  // Escape closes the form, but never the confirmation step (that has its own
  // Cancel) and never while a request is in flight.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy && !confirmOpen) onClose?.();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, confirmOpen, onClose]);

  const clearError = (field) =>
    setErrors((previous) => (previous[field] ? { ...previous, [field]: "" } : previous));

  const handleDecisionChange = (next) => {
    setDecision(next);
    setErrors({});
  };

  const handleRenewChange = (field) => (event) => {
    const nextValue = event?.target ? event.target.value : event;
    setRenewValues((previous) => ({ ...previous, [field]: nextValue }));
    clearError(field);
  };

  const handleSave = () => {
    if (busy) return;

    const result = isRenew
      ? validateRenewal({ ...renewValues, currentStart, currentEnd })
      : validateDoNotRenew(nonRenewValues);

    if (!result.isValid) {
      setErrors(result.fields);
      showError("Please complete the required contract details.", {
        key: "contract-decision",
      });
      return;
    }

    setErrors({});
    setConfirmOpen(true);
  };

  const applyDecision = async () => {
    if (busy) return;

    setBusy(true);
    try {
      await decideContractRenewal(
        employee.employee_id,
        buildDecisionPayload(decision, values, employee),
      );

      setConfirmOpen(false);
      showSuccess(
        isRenew
          ? "Contract renewed successfully."
          : `Contract marked "${nonRenewValues.reason}" and moved to the Archive.`,
        { key: "contract-decision" },
      );

      onComplete?.(decision);
      onClose?.();
    } catch (err) {
      setConfirmOpen(false);

      if (err.fields) {
        const mapped = {};
        for (const [key, message] of Object.entries(err.fields)) {
          mapped[SERVER_FIELD_MAP[key] || key] = message;
        }
        setErrors(mapped);
      }

      showError(
        err.message || "Could not save this contract decision. Please try again.",
        { key: "contract-decision" },
      );
    } finally {
      setBusy(false);
    }
  };

  const confirm = decisionConfirm(decision, values, employee);

  return createPortal(
    <>
      {/* Fixed Light Mode: the Add/Manage Contract form never follows a
          dark app theme. */}
      <div
        className="manage-contract-overlay force-light-theme"
        onMouseDown={() => {
          if (!busy && !confirmOpen) onClose?.();
        }}
      >
        <div
          className="manage-contract-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-contract-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          {/* =============================================
              HEADER
          ============================================= */}

          <div className="manage-contract-header">
            <div className="manage-contract-header-content">
              <h2 id="manage-contract-title">Manage Contract</h2>
            </div>

            <button
              type="button"
              className="manage-contract-close-button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>

          {/* =============================================
              BODY
          ============================================= */}

          <div className="manage-contract-modal-body">
            {/* ---------------------------------------------
                1 · CURRENT CONTRACT
            --------------------------------------------- */}

            <div className="manage-contract-section">
              <div className="manage-contract-section-header">
                <span className="manage-contract-section-number" aria-hidden="true">
                  1
                </span>
                <div>
                  <h3>Current Contract Information</h3>
                  <p className="manage-contract-section-description">
                    The term this record is on now. Renewing closes these dates
                    into Contract History and adds the renewed term as a new
                    record; not renewing ends the engagement.
                  </p>
                </div>
              </div>

              <div className="manage-contract-current">
                <div className="manage-contract-full">
                  <span>Employee Name</span>
                  <strong>{fullName}</strong>
                </div>

                <div>
                  <span>Position Title</span>
                  <strong>{positionTitle || "—"}</strong>
                </div>

                <div>
                  <span>Employment Status</span>
                  <strong>{contractType}</strong>
                </div>

                <div>
                  <span>Contract Start Date</span>
                  <strong>
                    {currentStart ? formatDisplayDate(currentStart) : "No start date"}
                  </strong>
                </div>

                <div>
                  <span>Contract End Date</span>
                  <strong>
                    {currentEnd ? formatDisplayDate(currentEnd) : "Open-ended"}
                  </strong>
                </div>
              </div>
            </div>

            {/* ---------------------------------------------
                2 · CONTRACT DECISION
            --------------------------------------------- */}

            <div className="manage-contract-section">
              <div className="manage-contract-section-header">
                <span className="manage-contract-section-number" aria-hidden="true">
                  2
                </span>
                <div>
                  <h3>Contract Decision</h3>
                  <p className="manage-contract-section-description">
                    Choose what happens at the end of the current contract.
                    Nothing is saved until you confirm.
                  </p>
                </div>
              </div>

              <div className="manage-contract-field manage-contract-action">
                <SelectDropdown
                  id="manage-contract-action"
                  label="Contract Action"
                  value={decision}
                  options={CONTRACT_ACTION_OPTIONS}
                  inlinePanel
                  panelClassName="coe-select-panel coe-select-panel-inline manage-contract-select-panel"
                  onChange={handleDecisionChange}
                />
              </div>

              {isRenew ? (
                <div className="manage-contract-grid">
                  <div className="manage-contract-field">
                    <label htmlFor="manage-contract-start">
                      Contract Start Date <em className="required-mark">*</em>
                    </label>
                    <div className="manage-contract-date-wrap">
                      <input
                        id="manage-contract-start"
                        type="date"
                        value={renewValues.contractStart}
                        onChange={handleRenewChange("contractStart")}
                        className={errors.contractStart ? "invalid" : undefined}
                      />
                      <CalendarDays size={14} className="manage-contract-date-icon" />
                    </div>
                    {errors.contractStart && (
                      <p className="manage-contract-error">{errors.contractStart}</p>
                    )}
                  </div>

                  <div className="manage-contract-field">
                    <label htmlFor="manage-contract-end">
                      Contract End Date <em className="required-mark">*</em>
                    </label>
                    <div className="manage-contract-date-wrap">
                      <input
                        id="manage-contract-end"
                        type="date"
                        value={renewValues.contractEnd}
                        onChange={handleRenewChange("contractEnd")}
                        className={errors.contractEnd ? "invalid" : undefined}
                      />
                      <CalendarDays size={14} className="manage-contract-date-icon" />
                    </div>
                    {errors.contractEnd && (
                      <p className="manage-contract-error">{errors.contractEnd}</p>
                    )}
                  </div>

                  <div className="manage-contract-field manage-contract-full">
                    <SelectDropdown
                      id="manage-contract-type"
                      label="Employment Status"
                      value={renewValues.employmentStatusName}
                      options={CONTRACT_TYPE_OPTIONS}
                      inlinePanel
                      panelClassName="coe-select-panel coe-select-panel-inline manage-contract-select-panel"
                      onChange={(value) => {
                        setRenewValues((previous) => ({
                          ...previous,
                          employmentStatusName: value,
                        }));
                        clearError("employmentStatusName");
                      }}
                    />
                    {errors.employmentStatusName && (
                      <p className="manage-contract-error">
                        {errors.employmentStatusName}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="manage-contract-grid">
                  <div className="manage-contract-field manage-contract-full">
                    <SelectDropdown
                      id="manage-contract-reason"
                      label="Reason for Separation"
                      value={nonRenewValues.reason}
                      options={SEPARATION_REASON_OPTIONS}
                      inlinePanel
                      panelClassName="coe-select-panel coe-select-panel-inline manage-contract-select-panel"
                      onChange={(value) => {
                        setNonRenewValues((previous) => ({
                          ...previous,
                          reason: value,
                        }));
                        clearError("reason");
                      }}
                    />
                    {errors.reason && (
                      <p className="manage-contract-error">{errors.reason}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* =============================================
              FIXED FOOTER
          ============================================= */}

          <div className="manage-contract-footer">
            <button
              type="button"
              className="manage-contract-cancel"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>

            <button
              type="button"
              className={`manage-contract-submit${
                isRenew ? "" : " manage-contract-submit-danger"
              }`}
              onClick={handleSave}
              disabled={busy}
            >
              {/* Non-renewal: the button names the reason selected above, so
                  the action it triggers is never mislabelled. */}
              {isRenew
                ? "Renew Contract"
                : nonRenewValues.reason || "Do Not Renew"}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={confirm.title}
        message={confirm.message}
        confirmLabel={confirm.confirmLabel}
        cancelLabel="Go Back"
        danger={confirm.danger}
        busy={busy}
        onConfirm={applyDecision}
        onCancel={() => setConfirmOpen(false)}
      />
    </>,
    document.body,
  );
}
