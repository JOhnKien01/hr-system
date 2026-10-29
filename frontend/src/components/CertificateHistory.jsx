import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

import EmptyState from "./EmptyState";
import FilterDropdown from "./FilterDropdown";
import LoadStateMessage from "./LoadStateMessage";
import AuditDetailsModal from "./AuditDetailsModal";
import ConfirmDialog from "./ConfirmDialog";

import {
  deleteCertificateRecord,
  deleteEmployeeCertificateHistory,
  downloadRecordFile,
  getCertificateHistory,
  previewRecordFile,
} from "../api/auditHistoryApi";
import {
  CERTIFICATE_PAGE_SIZE,
  distinctValues,
  filterCertificates,
  formatAuditTimestamp,
  formatFileSize,
  paginate,
  sortNewestFirst,
} from "../utils/auditHistory";
import { showError, showSuccess } from "../utils/toast";

import "../styles/components/RecordAudit.css";

// Optional certificate metadata the generation form carries into the record.
// Only fields present on the row are shown.
const METADATA_FIELDS = [
  ["issuedDate", "Certificate Date"],
  ["employmentStatus", "Employment Status"],
  ["employmentPeriod", "Employment Period"],
  ["position", "Position"],
  ["salaryGrade", "Salary Grade"],
  ["basicSalary", "Basic Salary"],
  ["rata", "RATA"],
  ["pera", "PERA"],
  ["requester", "Requested By"],
  ["contractType", "Contract Type"],
  ["engagementDate", "Date Hired"],
  ["separationDate", "Date of Separation"],
  ["signatoryName", "Signatory"],
  ["signatoryPosition", "Signatory Position"],
];

function pageWindow(currentPage, totalPages) {
  const pages = new Set([1, totalPages, currentPage]);
  if (currentPage > 1) pages.add(currentPage - 1);
  if (currentPage < totalPages) pages.add(currentPage + 1);

  return [...pages]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
}

export default function CertificateHistory({
  employeeId,
  employeeName,
  refreshKey = 0,
}) {
  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [generatedBy, setGeneratedBy] = useState("");
  const [page, setPage] = useState(1);

  const [details, setDetails] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [certificateToDelete, setCertificateToDelete] = useState(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [clearHistoryConfirmation, setClearHistoryConfirmation] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [clearHistoryRequested, setClearHistoryRequested] = useState(false);

  const deleteInFlightRef = useRef(false);
  const previewUrlRef = useRef("");

  const loadCertificates = useCallback(
    async ({ silent = false } = {}) => {
      if (!employeeId) return;

      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const rows = await getCertificateHistory(employeeId);
        setCertificates(sortNewestFirst(rows));
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [employeeId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch for the active employee tab
    loadCertificates();
  }, [loadCertificates, refreshKey]);

  // Revoke the last preview whenever the details dialog closes or this tab
  // unmounts.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const actorOptions = useMemo(
    () => distinctValues(certificates, (row) => row.generated_by),
    [certificates],
  );

  const filteredCertificates = useMemo(
    () =>
      filterCertificates(certificates, {
        search,
        generatedBy,
      }),
    [certificates, search, generatedBy],
  );

  const {
    items: pageItems,
    currentPage,
    totalPages,
  } = paginate(filteredCertificates, page, CERTIFICATE_PAGE_SIZE);

  const hasFilters = Boolean(search || generatedBy);

  const clearFilters = () => {
    setSearch("");
    setGeneratedBy("");
    setPage(1);
  };

  const closeDetails = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    setPreviewUrl("");
    setPreviewLoading(false);
    setDetails(null);
  };

  const openDetails = (certificate) => {
    closeDetails();
    setDetails(certificate);
  };

  const handleDownload = async (certificate) => {
    setDownloadingId(certificate.certificate_id);

    try {
      await downloadRecordFile(
        `/certificates/${certificate.certificate_id}/file`,
        certificate.file_name || `${certificate.reference_number}.pdf`,
      );
      showSuccess("Certificate downloaded successfully.", { key: "certificate-history" });
    } catch {
      showError("Could not download the certificate. Please try again.", {
        key: "certificate-history",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const openDeleteConfirmation = (certificate) => {
    setCertificateToDelete(certificate);
    setDeletePassword("");
    setShowDeletePassword(false);
    setDeleteError("");
  };

  const openClearHistoryConfirmation = () => {
    setClearHistoryRequested(true);
    setCertificateToDelete(null);
    setDeletePassword("");
    setClearHistoryConfirmation("");
    setShowDeletePassword(false);
    setDeleteError("");
  };

  const closeDeleteConfirmation = () => {
    if (deleting) return;
    setCertificateToDelete(null);
    setClearHistoryRequested(false);
    setDeletePassword("");
    setClearHistoryConfirmation("");
    setDeleteError("");
  };

  const handleDelete = async () => {
    if ((!certificateToDelete && !clearHistoryRequested) || deleteInFlightRef.current) return;
    if (clearHistoryRequested && clearHistoryConfirmation.trim().toUpperCase() !== "DELETE") {
      setDeleteError('Type "DELETE" to continue.');
      return;
    }
    if (certificateToDelete && !deletePassword) {
      setDeleteError("Enter your current password to continue.");
      return;
    }

    deleteInFlightRef.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      if (clearHistoryRequested) {
        await deleteEmployeeCertificateHistory(employeeId, clearHistoryConfirmation);
        setCertificates([]);
        setPage(1);
        setClearHistoryRequested(false);
        showSuccess("Certificate history cleared.", { key: "certificate-history" });
      } else {
        await deleteCertificateRecord(certificateToDelete.certificate_id, deletePassword);
        setCertificates((previous) =>
          previous.filter((row) => row.certificate_id !== certificateToDelete.certificate_id),
        );
        if (pageItems.length === 1 && currentPage > 1) setPage(currentPage - 1);
        setCertificateToDelete(null);
        showSuccess("Certificate history record deleted.", { key: "certificate-history" });
      }
      setDeletePassword("");
      setClearHistoryConfirmation("");
    } catch (err) {
      setDeleteError(err?.message || "Could not delete this certificate. Please try again.");
      if (err?.status === 401) setDeletePassword("");
    } finally {
      deleteInFlightRef.current = false;
      setDeleting(false);
    }
  };

  const handlePreview = async () => {
    if (!details || previewLoading) return;

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
      setPreviewUrl("");
      return;
    }

    setPreviewLoading(true);
    try {
      const url = await previewRecordFile(
        `/certificates/${details.certificate_id}/file?disposition=inline`,
      );
      previewUrlRef.current = url;
      setPreviewUrl(url);
    } catch {
      showError("Could not preview the certificate. Please try again.", {
        key: "certificate-history",
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const detailFields = details
    ? [
        { label: "Certificate Type", value: details.certificate_type },
        {
          label: "Employee",
          value: details.employee_name || employeeName,
        },
        { label: "Reference Number", value: details.reference_number },
        {
          label: "Date Generated",
          value: formatAuditTimestamp(details.generated_at),
        },
        { label: "Generated By", value: details.generated_by },
        { label: "File Format", value: details.file_format },
        { label: "File Name", value: details.file_name },
        { label: "File Size", value: formatFileSize(details.file_size) },
        ...METADATA_FIELDS.filter(
          ([key]) => details.metadata && details.metadata[key],
        ).map(([key, label]) => ({ label, value: details.metadata[key] })),
      ]
    : [];

  return (
    <div className="record-audit-wrapper">
      <div className="record-audit-panel">
        <div className="record-audit-header">
          <div>
            <h3>Certificate History</h3>

          </div>

          <div className="record-audit-header-actions">
            <span className="record-audit-count">
              {certificates.length}{" "}
              {certificates.length === 1 ? "Certificate" : "Certificates"}
            </span>

            {certificates.length > 0 && (
              <button
                type="button"
                className="confirm-danger-btn"
                onClick={openClearHistoryConfirmation}
                disabled={deleting || loading || refreshing}
                title="Clear all certificate history for this employee"
                aria-label={`Clear all ${certificates.length} certificate history records`}
              >
                <Trash2 size={14} />
                Clear History
              </button>
            )}

            <button
              type="button"
              className="record-audit-icon-btn"
              onClick={() => loadCertificates({ silent: true })}
              disabled={loading || refreshing}
              title="Reload certificate history"
              aria-label="Reload certificate history"
            >
              <RefreshCw size={15} className={refreshing ? "audit-spin" : undefined} />
            </button>
          </div>
        </div>

        <div className="record-audit-toolbar">
          <label className="record-audit-search">
            <Search size={14} />
            <input
              type="text"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search certificate details"
              aria-label="Search certificate history"
            />
            {search && (
              <button
                type="button"
                className="record-audit-search-clear"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </label>

          <FilterDropdown
            label="Generated By"
            value={generatedBy}
            onChange={(value) => {
              setGeneratedBy(value);
              setPage(1);
            }}
            options={actorOptions.map((value) => ({ value, label: value }))}
          />

          {hasFilters && (
            <button
              type="button"
              className="record-audit-reset"
              onClick={clearFilters}
            >
              <X size={13} />
              Reset
            </button>
          )}
        </div>

        {loading ? (
          <LoadStateMessage variant="loading" title="Loading certificate history" />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Certificate history unavailable"
            detail={error}
          />
        ) : certificates.length === 0 ? (
          <EmptyState
            icon={Award}
            title="No certificates generated yet"
            description="Generate a certificate from this employee's profile and it will appear here, with the exact file available to download again."
            compact
          />
        ) : filteredCertificates.length === 0 ? (
          <EmptyState
            icon={Award}
            title="No certificates match your filters"
            description="Clear the search or filters to see the employee's generated certificates."
            compact
          />
        ) : (
          <>
            <div className="record-audit-table-wrapper">
              <table className="record-audit-table">
                <thead>
                  <tr>
                    <th>Certificate</th>
                    <th>Reference Number</th>
                    <th>Generated By</th>
                    <th>Date Generated</th>
                    <th
                      className="record-audit-actions-head"
                      aria-label="Certificate options"
                    />
                  </tr>
                </thead>

                <tbody>
                  {pageItems.map((certificate) => (
                    <tr key={certificate.certificate_id}>
                      <td>
                        <span className="record-audit-primary">
                          {certificate.certificate_type}
                        </span>
                      </td>
                      <td className="record-audit-mono">
                        {certificate.reference_number}
                      </td>
                      <td>{certificate.generated_by}</td>
                      <td>{formatAuditTimestamp(certificate.generated_at)}</td>
                      <td>
                        <div className="record-audit-actions">
                          <button
                            type="button"
                            className="record-audit-action-btn"
                            onClick={() => handleDownload(certificate)}
                            disabled={
                              downloadingId === certificate.certificate_id
                            }
                            title="Download the stored certificate"
                          >
                            <Download size={14} />
                            {downloadingId === certificate.certificate_id
                              ? "Preparing…"
                              : "Download"}
                          </button>

                          <button
                            type="button"
                            className="record-audit-action-btn record-audit-action-black"
                            onClick={() => openDetails(certificate)}
                            title="View certificate details"
                          >
                            <Eye size={14} />
                            Details
                          </button>

                          <button
                            type="button"
                            className="record-audit-action-btn record-audit-delete-action"
                            onClick={() => openDeleteConfirmation(certificate)}
                            title={`Delete ${certificate.certificate_type} history`}
                            aria-label={`Delete ${certificate.certificate_type}, reference ${certificate.reference_number}`}
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="record-audit-pagination">

              {totalPages > 1 && (
                <div className="record-audit-pages">
                  <button
                    type="button"
                    className="record-audit-page-btn"
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={15} />
                  </button>

                  {pageWindow(currentPage, totalPages).map((pageNumber, index, pages) => (
                    <span className="record-audit-page-group" key={pageNumber}>
                      {index > 0 && pageNumber - pages[index - 1] > 1 && (
                        <span className="record-audit-page-ellipsis">…</span>
                      )}
                      <button
                        type="button"
                        className={`record-audit-page-btn${
                          pageNumber === currentPage ? " active" : ""
                        }`}
                        onClick={() => setPage(pageNumber)}
                        aria-current={
                          pageNumber === currentPage ? "page" : undefined
                        }
                      >
                        {pageNumber}
                      </button>
                    </span>
                  ))}

                  <button
                    type="button"
                    className="record-audit-page-btn"
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                    aria-label="Next page"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {(certificateToDelete || clearHistoryRequested) && (
        <ConfirmDialog
          open
          title={clearHistoryRequested ? "Clear certificate history?" : "Delete certificate history?"}
          message={clearHistoryRequested
            ? `This will permanently remove all ${certificates.length} certificate history records for ${employeeName || "this employee"}. This cannot be undone.`
            : `This will permanently remove the ${certificateToDelete.certificate_type} history record for ${certificateToDelete.employee_name || employeeName || "this employee"} (reference ${certificateToDelete.reference_number}). The certificate history entry will be removed${certificateToDelete.file_retained ? " and its stored PDF will be removed if no other history record uses it" : ""}. This cannot be undone.`}
          confirmLabel="Delete Permanently"
          cancelLabel="Cancel"
          danger
          busy={deleting}
          onConfirm={handleDelete}
          onCancel={closeDeleteConfirmation}
        >
          <div className="confirm-field record-audit-delete-field">
            {clearHistoryRequested ? (
              <>
                <label className="record-audit-delete-label" htmlFor="certificate-clear-confirmation">
                  Type DELETE to confirm
                </label>
                <input
                  id="certificate-clear-confirmation"
                  type="text"
                  value={clearHistoryConfirmation}
                  onChange={(event) => {
                    setClearHistoryConfirmation(event.target.value);
                    setDeleteError("");
                  }}
                  autoComplete="off"
                  autoFocus
                  required
                  disabled={deleting}
                  aria-invalid={Boolean(deleteError)}
                  aria-describedby={deleteError ? "certificate-delete-error" : undefined}
                />
              </>
            ) : (
              <>
                <label className="record-audit-delete-label" htmlFor="certificate-delete-password">Enter your current password</label>
                <span className="record-audit-password-input">
                  <input
                    id="certificate-delete-password"
                    type={showDeletePassword ? "text" : "password"}
                    value={deletePassword}
                    onChange={(event) => {
                      setDeletePassword(event.target.value);
                      setDeleteError("");
                    }}
                    autoComplete="current-password"
                    autoFocus
                    required
                    disabled={deleting}
                    aria-invalid={Boolean(deleteError)}
                    aria-describedby={deleteError ? "certificate-delete-error" : undefined}
                  />
                  <button
                    type="button"
                    className="record-audit-password-toggle"
                    onClick={() => setShowDeletePassword((visible) => !visible)}
                    aria-label={showDeletePassword ? "Hide password" : "Show password"}
                    title={showDeletePassword ? "Hide password" : "Show password"}
                    disabled={deleting}
                  >
                    {showDeletePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
              </>
            )}
            {deleteError && (
              <span id="certificate-delete-error" className="record-audit-delete-error" role="alert">
                {deleteError}
              </span>
            )}
          </div>
        </ConfirmDialog>
      )}

      {details && (
        <AuditDetailsModal
          title={details.certificate_type}
          subtitle={`Reference ${details.reference_number}`}
          fields={detailFields}
          onClose={closeDetails}
          footer={
            <>
              <button
                type="button"
                className="record-audit-modal-btn"
                onClick={closeDetails}
              >
                Close
              </button>

              {details.file_format === "PDF" && (
                <button
                  type="button"
                  className="record-audit-modal-btn record-audit-modal-muted"
                  onClick={handlePreview}
                  disabled={previewLoading}
                >
                  <Eye size={14} />
                  {previewLoading
                    ? "Loading preview…"
                    : previewUrl
                      ? "Hide preview"
                      : "Preview PDF"}
                </button>
              )}

              <button
                type="button"
                className="record-audit-modal-btn record-audit-modal-primary"
                onClick={() => handleDownload(details)}
                disabled={downloadingId === details.certificate_id}
              >
                <Download size={14} />
                Download Again
              </button>
            </>
          }
        >
          <p className="record-audit-note">
            This is the file stored when the certificate was generated. Downloading
            it does not create a new certificate.
          </p>

          {previewUrl && (
            <iframe
              key={previewUrl}
              className="record-audit-preview"
              title="Stored certificate preview"
              src={previewUrl}
            />
          )}
        </AuditDetailsModal>
      )}
    </div>
  );
}
