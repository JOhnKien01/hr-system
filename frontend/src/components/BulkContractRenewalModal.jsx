import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MinusCircle,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";

import ConfirmDialog from "./ConfirmDialog";
import { decideContractRenewal, getContractEmployees } from "../api/contractApi";
import { formatDisplayDate } from "../utils/date";
import { formatEmployeeName } from "../utils/display";
import usePhilippineToday from "../hooks/usePhilippineToday";
import {
  BULK_RENEWAL_RESULT,
  BULK_RENEWAL_STATUS,
  DEFAULT_RENEWAL_MONTHS,
  MAX_RENEWAL_MONTHS,
  MIN_RENEWAL_MONTHS,
  addMonthsIso,
  buildBulkRenewalPayload,
  buildBulkRenewalRows,
  bulkRenewalResultSummary,
  employeeNameOf,
  isRenewalAlreadyCreated,
  suggestRenewalPeriod,
  summarizeBulkRenewal,
  validateBulkRenewalRow,
} from "../utils/bulkContractRenewal";
import { addDaysIso } from "../utils/contractDecision";

import "../styles/components/ManageContractModal.css";
import "../styles/components/BulkContractRenewal.css";

// =========================================================
// BULK CONTRACT RENEWAL
//
// The single Manage Contract renewal, extended to a multi-select:
//
//   review     each selected contract gets its OWN proposed term (the day
//              after its current end date, for the chosen number of months),
//              validated individually. Ineligible records are shown with the
//              reason and are never submitted.
//   processing the existing per-contract endpoint is called one record at a
//              time, so every renewal keeps its own transaction. One failure
//              cannot roll back another employee's renewal.
//   results    per-record outcome, with a retry that first re-reads the list
//              to prove a failed record was not already renewed.
//
// Nothing is written until the confirmation dialog is accepted.
// =========================================================

const RESULT_LABEL = {
  [BULK_RENEWAL_RESULT.SUCCESS]: "Renewed",
  [BULK_RENEWAL_RESULT.FAILED]: "Failed",
  [BULK_RENEWAL_RESULT.SKIPPED]: "Skipped",
};

function showDate(value) {
  return value ? formatDisplayDate(value) : "—";
}

export default function BulkContractRenewalModal({ contracts = [], onClose, onProcessed }) {
  const today = usePhilippineToday();

  const [months, setMonths] = useState(DEFAULT_RENEWAL_MONTHS);
  const [rows, setRows] = useState(() => buildBulkRenewalRows(contracts, DEFAULT_RENEWAL_MONTHS));

  const [stage, setStage] = useState("review"); // review | processing | results
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState({
    done: 0,
    total: 0,
    success: 0,
    failed: 0,
    current: "",
  });

  const runningRef = useRef(false);

  const reviewed = rows.map((row) => ({
    row,
    validation: validateBulkRenewalRow(row, { today }),
  }));

  const eligibleRows = reviewed
    .filter((item) => item.validation.status === BULK_RENEWAL_STATUS.ELIGIBLE)
    .map((item) => item.row);

  const reviewSummary = summarizeBulkRenewal(rows, { today });
  const resultSummary = bulkRenewalResultSummary(rows);
  const failedCount = resultSummary.failed;

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy && !confirmOpen) onClose?.();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, confirmOpen, onClose]);

  // A new common length recalculates every employee's own term from that
  // employee's current end date; rows the administrator adjusted by hand keep
  // their dates.
  const handleMonthsChange = (event) => {
    const next = Number(event.target.value);
    if (!Number.isFinite(next) || next < MIN_RENEWAL_MONTHS || next > MAX_RENEWAL_MONTHS) return;

    setMonths(next);
    setRows((previous) =>
      previous.map((row) =>
        row.manual ? row : { ...row, ...suggestRenewalPeriod(row.contract, next) },
      ),
    );
  };

  const handleDateChange = (rowKey, field, value) => {
    setRows((previous) =>
      previous.map((row) => {
        if (row.key !== rowKey) return row;

        if (field === "contractStart") {
          return {
            ...row,
            contractStart: value,
            contractEnd: addDaysIso(addMonthsIso(value, months), -1),
            manual: true,
          };
        }

        return { ...row, contractEnd: value, manual: true };
      }),
    );
  };

  const execute = async (targets) => {
    if (runningRef.current || !targets.length) return;

    runningRef.current = true;
    setBusy(true);
    setStage("processing");
    setNotice("");

    const total = targets.length;
    const successfulIds = [];
    let successCount = 0;
    let failedCountNow = 0;

    setProgress({
      done: 0,
      total,
      success: 0,
      failed: 0,
      current: employeeNameOf(targets[0].contract),
    });

    for (let index = 0; index < total; index += 1) {
      const row = targets[index];

      try {
        await decideContractRenewal(row.employee_id, buildBulkRenewalPayload(row));
        successCount += 1;
        successfulIds.push(row.employee_id);
        setRows((previous) =>
          previous.map((item) =>
            item.key === row.key
              ? { ...item, result: { status: BULK_RENEWAL_RESULT.SUCCESS, remark: "Renewed" } }
              : item,
          ),
        );
      } catch (err) {
        failedCountNow += 1;
        setRows((previous) =>
          previous.map((item) =>
            item.key === row.key
              ? {
                  ...item,
                  result: {
                    status: BULK_RENEWAL_RESULT.FAILED,
                    remark: err?.message || "The renewal could not be completed.",
                  },
                }
              : item,
          ),
        );
      }

      setProgress({
        done: index + 1,
        total,
        success: successCount,
        failed: failedCountNow,
        current:
          index + 1 < total ? employeeNameOf(targets[index + 1].contract) : "",
      });
    }

    runningRef.current = false;
    setBusy(false);
    setStage("results");
    onProcessed?.({ successfulIds, successCount, failedCount: failedCountNow });
  };

  // Review-table rows that are not eligible are recorded as skipped so the
  // administrator sees exactly which records were left out and why.
  const confirmRenewal = async () => {
    if (busy || runningRef.current) return;

    setConfirmOpen(false);

    const skipped = reviewed.filter(
      (item) => item.validation.status !== BULK_RENEWAL_STATUS.ELIGIBLE,
    );

    if (skipped.length) {
      const reasonsByKey = new Map(
        skipped.map((item) => [
          item.row.key,
          item.validation.reasons.join(" ") || "Not eligible for renewal.",
        ]),
      );

      setRows((previous) =>
        previous.map((row) =>
          reasonsByKey.has(row.key)
            ? {
                ...row,
                result: {
                  status: BULK_RENEWAL_RESULT.SKIPPED,
                  remark: reasonsByKey.get(row.key),
                },
              }
            : row,
        ),
      );
    }

    await execute(eligibleRows);
  };

  const handleRetry = async () => {
    if (busy || runningRef.current) return;

    const failedRows = rows.filter(
      (row) => row.result?.status === BULK_RENEWAL_RESULT.FAILED,
    );
    if (!failedRows.length) return;

    setBusy(true);
    setNotice("");

    try {
      // Verify first: a request that failed after committing must not be sent
      // again. A moved end date proves a renewal already exists.
      const freshRows = await getContractEmployees();
      const freshById = new Map(
        (freshRows || []).map((row) => [String(row.employee_id), row]),
      );

      const retryRows = [];
      const skipReasons = new Map();

      for (const row of failedRows) {
        const current = freshById.get(String(row.employee_id));

        if (!current) {
          skipReasons.set(row.key, "This record is no longer in the active contract list.");
        } else if (isRenewalAlreadyCreated(row.currentEnd, current.separation_date)) {
          skipReasons.set(
            row.key,
            "A renewal already exists for this contract; it was not renewed again.",
          );
        } else {
          retryRows.push(row);
        }
      }

      if (skipReasons.size) {
        setRows((previous) =>
          previous.map((row) =>
            skipReasons.has(row.key)
              ? {
                  ...row,
                  result: {
                    status: BULK_RENEWAL_RESULT.SKIPPED,
                    remark: skipReasons.get(row.key),
                  },
                }
              : row,
          ),
        );
      }

      if (!retryRows.length) {
        setNotice("None of the failed records can be retried; see the updated remarks.");
        return;
      }

      await execute(retryRows);
    } catch (err) {
      setNotice(err?.message || "Could not verify the failed records. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const progressPercent =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return createPortal(
    <>
      <div
        className="manage-contract-overlay force-light-theme"
        onMouseDown={() => {
          if (!busy && !confirmOpen) onClose?.();
        }}
      >
        <div
          className="manage-contract-modal bulk-renewal-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-renewal-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="manage-contract-header">
            <div className="manage-contract-header-content">
              <h2 id="bulk-renewal-title">Bulk Contract Renewal</h2>
              <p className="bulk-renewal-header-subtitle">
                {rows.length} selected {rows.length === 1 ? "contract" : "contracts"}
                {stage === "review" && ` · ${reviewSummary.eligible} eligible`}
              </p>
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
            {stage === "review" && (
              <>
                <div className="manage-contract-section">
                  <div className="manage-contract-section-header">
                    <span className="manage-contract-section-number" aria-hidden="true">
                      1
                    </span>
                    <div>
                      <h3>Renewal Configuration</h3>
                      <p className="manage-contract-section-description">
                        Every contract is reviewed on its own dates. Each new term starts the
                        day after that contract&apos;s current end date and runs for the length
                        below; edit any row to adjust its dates individually.
                      </p>
                    </div>
                  </div>

                  <div className="bulk-renewal-config">
                    <div className="bulk-renewal-field">
                      <label htmlFor="bulk-renewal-months">Contract length (months)</label>
                      <input
                        id="bulk-renewal-months"
                        type="number"
                        min={MIN_RENEWAL_MONTHS}
                        max={MAX_RENEWAL_MONTHS}
                        step={1}
                        value={months}
                        onChange={handleMonthsChange}
                      />
                    </div>

                    <p className="bulk-renewal-hint">
                      Dates are calculated per employee, never copied from one row to another.
                      Existing COS and Job Order renewal rules apply unchanged.
                    </p>

                    <div className="bulk-renewal-chips" aria-label="Review summary">
                      <span className="bulk-renewal-chip is-eligible">
                        <strong>{reviewSummary.eligible}</strong> eligible
                      </span>
                      <span className="bulk-renewal-chip is-validation">
                        <strong>{reviewSummary.validation}</strong> validation
                      </span>
                      <span className="bulk-renewal-chip is-ineligible">
                        <strong>{reviewSummary.ineligible}</strong> not eligible
                      </span>
                      <span className="bulk-renewal-chip">
                        <strong>{reviewSummary.jobOrder}</strong> Job Order
                      </span>
                      <span className="bulk-renewal-chip">
                        <strong>{reviewSummary.contractOfService}</strong> Contract of Service
                      </span>
                    </div>
                  </div>
                </div>

                <div className="manage-contract-section">
                  <div className="manage-contract-section-header">
                    <span className="manage-contract-section-number" aria-hidden="true">
                      2
                    </span>
                    <div>
                      <h3>Review Selected Contracts</h3>
                      <p className="manage-contract-section-description">
                        Only eligible records are renewed. Ineligible and invalid records stay
                        in the list below with the reason they cannot be included.
                      </p>
                    </div>
                  </div>

                  <div className="bulk-renewal-table-wrap">
                    <table className="bulk-renewal-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Employee Name</th>
                          <th>Employment Type</th>
                          <th>Current Start</th>
                          <th>Current End</th>
                          <th>Proposed Start</th>
                          <th>Proposed End</th>
                          <th>Renewal Eligibility</th>
                        </tr>
                      </thead>

                      <tbody>
                        {reviewed.map(({ row, validation }, index) => (
                          <tr key={row.key}>
                            <td>{index + 1}</td>
                            <td className="bulk-renewal-name">
                              {formatEmployeeName(row.contract)}
                            </td>
                            <td>{row.employment_status_name || "—"}</td>
                            <td>{showDate(row.currentStart)}</td>
                            <td>{showDate(row.currentEnd)}</td>
                            <td>
                              <input
                                type="date"
                                className={`bulk-renewal-date-input${
                                  validation.fields.contractStart ? " invalid" : ""
                                }`}
                                value={row.contractStart}
                                aria-label={`Proposed start date for ${formatEmployeeName(row.contract)}`}
                                onChange={(event) =>
                                  handleDateChange(row.key, "contractStart", event.target.value)
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="date"
                                className={`bulk-renewal-date-input${
                                  validation.fields.contractEnd ? " invalid" : ""
                                }`}
                                value={row.contractEnd}
                                aria-label={`Proposed end date for ${formatEmployeeName(row.contract)}`}
                                onChange={(event) =>
                                  handleDateChange(row.key, "contractEnd", event.target.value)
                                }
                              />
                            </td>
                            <td>
                              {validation.status === BULK_RENEWAL_STATUS.ELIGIBLE && (
                                <span className="bulk-renewal-status is-eligible">
                                  <CheckCircle2 size={13} /> Eligible
                                </span>
                              )}

                              {validation.status === BULK_RENEWAL_STATUS.VALIDATION && (
                                <span className="bulk-renewal-status is-validation">
                                  <AlertTriangle size={13} /> Validation required
                                </span>
                              )}

                              {validation.status === BULK_RENEWAL_STATUS.INELIGIBLE && (
                                <span className="bulk-renewal-status is-ineligible">
                                  <XCircle size={13} /> Not eligible
                                </span>
                              )}

                              {validation.reasons.length > 0 && (
                                <p className="bulk-renewal-reason">
                                  {validation.reasons.join(" ")}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {stage === "processing" && (
              <div className="manage-contract-section bulk-renewal-progress">
                <div className="bulk-renewal-progress-head">
                  <Loader2 size={20} className="bulk-renewal-spin" />
                  <div>
                    <h3>Renewing contracts…</h3>
                    <p aria-live="polite">
                      {progress.current
                        ? `Processing ${progress.current}`
                        : "Finishing up…"}
                    </p>
                  </div>
                </div>

                <div
                  className="bulk-renewal-progress-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                >
                  <div
                    className="bulk-renewal-progress-fill"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                <div className="bulk-renewal-progress-counts">
                  <span>
                    {progress.done} of {progress.total} processed
                  </span>
                  <span className="is-success">{progress.success} renewed</span>
                  <span className="is-danger">{progress.failed} failed</span>
                  <span>{Math.max(progress.total - progress.done, 0)} remaining</span>
                </div>
              </div>
            )}

            {stage === "results" && (
              <>
                <div className="bulk-renewal-results-grid">
                  <div className="bulk-renewal-result-card">
                    <span>Total selected</span>
                    <strong>{resultSummary.total}</strong>
                  </div>
                  <div className="bulk-renewal-result-card is-success">
                    <span>Successfully renewed</span>
                    <strong>{resultSummary.success}</strong>
                  </div>
                  <div className="bulk-renewal-result-card is-danger">
                    <span>Failed renewals</span>
                    <strong>{resultSummary.failed}</strong>
                  </div>
                  <div className="bulk-renewal-result-card is-skipped">
                    <span>Skipped / ineligible</span>
                    <strong>{resultSummary.skipped}</strong>
                  </div>
                </div>

                {notice && (
                  <p className="bulk-renewal-notice" role="status">
                    {notice}
                  </p>
                )}

                <div className="manage-contract-section bulk-renewal-results-section">
                  <div className="manage-contract-section-header">
                    <span className="manage-contract-section-number" aria-hidden="true">
                      3
                    </span>
                    <div>
                      <h3>Detailed Results</h3>
                      <p className="manage-contract-section-description">
                        Successful renewals are already recorded in each employee&apos;s
                        Contract History. Failed records can be retried without touching the
                        renewals that succeeded.
                      </p>
                    </div>
                  </div>

                  <div className="bulk-renewal-table-wrap">
                    <table className="bulk-renewal-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Employee Name</th>
                          <th>Employment Type</th>
                          <th>Renewal Result</th>
                          <th>Previous Contract End</th>
                          <th>New Contract End</th>
                          <th>Remarks / Error Details</th>
                        </tr>
                      </thead>

                      <tbody>
                        {rows.map((row, index) => {
                          const status = row.result?.status;

                          return (
                            <tr key={row.key}>
                              <td>{index + 1}</td>
                              <td className="bulk-renewal-name">
                                {formatEmployeeName(row.contract)}
                              </td>
                              <td>{row.employment_status_name || "—"}</td>
                              <td>
                                <span
                                  className={`bulk-renewal-status${
                                    status === BULK_RENEWAL_RESULT.SUCCESS
                                      ? " is-eligible"
                                      : status === BULK_RENEWAL_RESULT.FAILED
                                        ? " is-ineligible"
                                        : " is-validation"
                                  }`}
                                >
                                  {status === BULK_RENEWAL_RESULT.SUCCESS && (
                                    <CheckCircle2 size={13} />
                                  )}
                                  {status === BULK_RENEWAL_RESULT.FAILED && (
                                    <XCircle size={13} />
                                  )}
                                  {status === BULK_RENEWAL_RESULT.SKIPPED && (
                                    <MinusCircle size={13} />
                                  )}
                                  {RESULT_LABEL[status] || "—"}
                                </span>
                              </td>
                              <td>{showDate(row.currentEnd)}</td>
                              <td>
                                {status === BULK_RENEWAL_RESULT.SUCCESS
                                  ? showDate(row.contractEnd)
                                  : "—"}
                              </td>
                              <td className="bulk-renewal-remark">
                                {row.result?.remark || "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="manage-contract-footer">
            {stage === "processing" ? (
              <button type="button" className="manage-contract-cancel" disabled>
                Processing…
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="manage-contract-cancel"
                  onClick={onClose}
                  disabled={busy}
                >
                  {stage === "results" ? "Close" : "Cancel"}
                </button>

                {stage === "review" && (
                  <button
                    type="button"
                    className="manage-contract-submit"
                    onClick={() => setConfirmOpen(true)}
                    disabled={busy || eligibleRows.length === 0}
                  >
                    Renew {eligibleRows.length}{" "}
                    {eligibleRows.length === 1 ? "Contract" : "Contracts"}
                  </button>
                )}

                {stage === "results" && failedCount > 0 && (
                  <button
                    type="button"
                    className="manage-contract-submit bulk-renewal-retry"
                    onClick={handleRetry}
                    disabled={busy}
                  >
                    <RefreshCw size={14} /> Retry Failed ({failedCount})
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Renew these contracts?"
        message={
          `${reviewSummary.eligible} eligible ${
            reviewSummary.eligible === 1 ? "contract" : "contracts"
          } will be renewed. ${
            reviewSummary.validation + reviewSummary.ineligible
          } selected ${
            reviewSummary.validation + reviewSummary.ineligible === 1 ? "record" : "records"
          } will be skipped. Job Order: ${reviewSummary.jobOrder}; Contract of Service: ${
            reviewSummary.contractOfService
          }. Each term starts after its own current end date and runs for ${months} ${
            months === 1 ? "month" : "months"
          }. Previous contract periods stay in Contract History.`
        }
        confirmLabel={`Renew ${reviewSummary.eligible} ${
          reviewSummary.eligible === 1 ? "Contract" : "Contracts"
        }`}
        cancelLabel="Go Back"
        danger={false}
        busy={busy}
        onConfirm={confirmRenewal}
        onCancel={() => setConfirmOpen(false)}
      />
    </>,
    document.body,
  );
}
