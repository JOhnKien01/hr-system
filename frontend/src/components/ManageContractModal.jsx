import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, RefreshCw, UserMinus, X } from "lucide-react";

import ConfirmDialog from "./ConfirmDialog";
import SelectDropdown from "./SelectDropdown";
import { decideContractRenewal } from "../api/contractApi";
import {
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

  // Neither action is selected initially — the user must choose deliberately.
  const [decision, setDecision] = useState(null);

  const [renewValues, setRenewValues] = useState({
    contractStart: suggested.contractStart,
    contractEnd: suggested.contractEnd,
    employmentStatusName:
      employee?.employment_status_name || "Contract of Service",
  });

  const [nonRenewValues, setNonRenewValues] = useState({
    reason: DEFAULT_SEPARATION_REASON,
    effectiveDate: currentEnd || "",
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
  const isEnd = decision === CONTRACT_DECISION.DO_NOT_RENEW;
  const values = isRenew ? renewValues : nonRenewValues;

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
    if (next === decision) return;
    setDecision(next);
    setErrors({});
    // Reset the form that belongs to the action being left so stale values
    // cannot be submitted after switching.
    if (next === CONTRACT_DECISION.RENEW) {
      setRenewValues({
        contractStart: suggested.contractStart,
        contractEnd: suggested.contractEnd,
        employmentStatusName:
          employee?.employment_status_name || "Contract of Service",
      });
    } else {
      setNonRenewValues({
        reason: DEFAULT_SEPARATION_REASON,
        effectiveDate: currentEnd || "",
      });
    }
  };

  const handleRenewChange = (field) => (event) => {
    const nextValue = event?.target ? event.target.value : event;
    setRenewValues((previous) => ({ ...previous, [field]: nextValue }));
    clearError(field);
  };

  const handleNonRenewChange = (field) => (event) => {
    const nextValue = event?.target ? event.target.value : event;
    setNonRenewValues((previous) => ({ ...previous, [field]: nextValue }));
    clearError(field);
  };

  const handleSave = () => {
    if (busy || !decision) return;

    const result = isRenew
      ? validateRenewal({ ...renewValues, currentStart, currentEnd })
      : validateDoNotRenew(nonRenewValues);

    // Effective end date validation (client-side, per current policy the
    // server stamps the effective date, so this only guards the displayed value).
    if (isEnd) {
      if (!nonRenewValues.effectiveDate) {
        setErrors((prev) => ({ ...prev, effectiveDate: "Enter a valid effective end date." }));
        showError("Please complete the required contract details.", { key: "contract-decision" });
        return;
      }
    }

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
          : "Contract ended successfully.",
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

          <div className="manage-contract-modal-body">
            {/* Section 1: Current Contract Information */}
            <div className="manage-contract-section">
              <div className="manage-contract-section-header">
                <span className="manage-contract-section-number" aria-hidden="true">
                  1
                </span>
                <div>
                  <h3>Current Contract Information</h3>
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

            {/* Section 2: Choose a Contract Outcome */}
            <div className="manage-contract-section">
              <div className="manage-contract-section-header">
                <span className="manage-contract-section-number" aria-hidden="true">
                  2
                </span>
                <div>
                  <h3>Choose a Contract Outcome</h3>
                </div>
              </div>

              <div className="manage-contract-action-cards">
                <button
                  type="button"
                  className={`manage-contract-action-card${isRenew ? " is-selected" : ""}`}
                  onClick={() => handleDecisionChange(CONTRACT_DECISION.RENEW)}
                  aria-pressed={isRenew}
                >
                  <span className="manage-contract-action-card-icon" aria-hidden="true">
                    <RefreshCw size={18} />
                  </span>
                  <span className="manage-contract-action-card-title">Renew Contract</span>
                </button>

                <button
                  type="button"
                  className={`manage-contract-action-card${isEnd ? " is-selected" : ""}`}
                  onClick={() => handleDecisionChange(CONTRACT_DECISION.DO_NOT_RENEW)}
                  aria-pressed={isEnd}
                >
                  <span className="manage-contract-action-card-icon" aria-hidden="true">
                    <UserMinus size={18} />
                  </span>
                  <span className="manage-contract-action-card-title">End Engagement</span>
                </button>
              </div>
            </div>

            {/* Renewal Form */}
            {isRenew && (
              <div className="manage-contract-section">
                <div className="manage-contract-section-header">
                  <span className="manage-contract-section-number" aria-hidden="true">
                    3
                  </span>
                  <div>
                    <h3>New Contract Details</h3>
                  </div>
                </div>

                <div className="manage-contract-grid">
                  <div className="manage-contract-field">
                    <label htmlFor="manage-contract-start">
                      New Contract Start Date <em className="required-mark">*</em>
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
                      New Contract End Date <em className="required-mark">*</em>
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
              </div>
            )}

            {/* End Engagement Form */}
            {isEnd && (
              <div className="manage-contract-section">
                <div className="manage-contract-section-header">
                  <span className="manage-contract-section-number" aria-hidden="true">
                    3
                  </span>
                  <div>
                    <h3>End-of-Engagement Details</h3>
                  </div>
                </div>

                <div className="manage-contract-grid">
                  <div className="manage-contract-field">
                    <label htmlFor="manage-contract-effective">
                      Effective End Date <em className="required-mark">*</em>
                    </label>
                    <div className="manage-contract-date-wrap">
                      <input
                        id="manage-contract-effective"
                        type="date"
                        value={nonRenewValues.effectiveDate}
                        onChange={handleNonRenewChange("effectiveDate")}
                        className={errors.effectiveDate ? "invalid" : undefined}
                      />
                      <CalendarDays size={14} className="manage-contract-date-icon" />
                    </div>
                    {errors.effectiveDate && (
                      <p className="manage-contract-error">{errors.effectiveDate}</p>
                    )}
                  </div>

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
              </div>
            )}
          </div>

          <div className="manage-contract-footer">
            <button
              type="button"
              className="manage-contract-cancel"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>

            {decision === null ? (
              <button
                type="button"
                className="manage-contract-submit"
                disabled
              >
                Confirm
              </button>
            ) : (
              <button
                type="button"
                className={`manage-contract-submit${
                  isRenew ? "" : " manage-contract-submit-danger"
                }`}
                onClick={handleSave}
                disabled={busy}
              >
                {isRenew ? "Renew Contract" : "End Engagement"}
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={confirm.title}
        message={confirm.message}
        confirmLabel={confirm.confirmLabel}
        cancelLabel="Cancel"
        danger={confirm.danger}
        busy={busy}
        onConfirm={applyDecision}
        onCancel={() => setConfirmOpen(false)}
      />
    </>,
    document.body,
  );
}