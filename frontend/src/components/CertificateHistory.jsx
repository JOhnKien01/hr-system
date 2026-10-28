import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import EmptyState from "./EmptyState";
import FilterDropdown from "./FilterDropdown";
import LoadStateMessage from "./LoadStateMessage";
import AuditDetailsModal from "./AuditDetailsModal";

import {
  downloadRecordFile,
  getCertificateHistory,
  previewRecordFile,
} from "../api/auditHistoryApi";
import {
  AUDIT_PAGE_SIZE,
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

export default function CertificateHistory({ employeeId, employeeName }) {
  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [certificateType, setCertificateType] = useState("");
  const [generatedBy, setGeneratedBy] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const [details, setDetails] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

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
  }, [loadCertificates]);

  // Revoke the last preview whenever the details dialog closes or this tab
  // unmounts.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const typeOptions = useMemo(
    () => distinctValues(certificates, (row) => row.certificate_type),
    [certificates],
  );
  const actorOptions = useMemo(
    () => distinctValues(certificates, (row) => row.generated_by),
    [certificates],
  );

  const filteredCertificates = useMemo(
    () =>
      filterCertificates(certificates, {
        search,
        certificateType,
        generatedBy,
        from: fromDate,
        to: toDate,
      }),
    [certificates, search, certificateType, generatedBy, fromDate, toDate],
  );

  const {
    items: pageItems,
    currentPage,
    totalPages,
    firstResult,
    lastResult,
  } = paginate(filteredCertificates, page, AUDIT_PAGE_SIZE);

  const hasFilters = Boolean(
    search || certificateType || generatedBy || fromDate || toDate,
  );

  const clearFilters = () => {
    setSearch("");
    setCertificateType("");
    setGeneratedBy("");
    setFromDate("");
    setToDate("");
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
            <p>
              Certificates generated from this employee's profile. The stored
              file can be downloaded again without regenerating it.
            </p>
          </div>

          <div className="record-audit-header-actions">
            <span className="record-audit-count">
              {certificates.length}{" "}
              {certificates.length === 1 ? "Certificate" : "Certificates"}
            </span>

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
              placeholder="Search type, reference number or generated by"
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
            label="Certificate Type"
            value={certificateType}
            onChange={(value) => {
              setCertificateType(value);
              setPage(1);
            }}
            options={typeOptions.map((value) => ({ value, label: value }))}
          />

          <FilterDropdown
            label="Generated By"
            value={generatedBy}
            onChange={(value) => {
              setGeneratedBy(value);
              setPage(1);
            }}
            options={actorOptions.map((value) => ({ value, label: value }))}
          />

          <label className="record-audit-date">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPage(1);
              }}
              aria-label="Certificates generated from"
            />
          </label>

          <label className="record-audit-date">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPage(1);
              }}
              aria-label="Certificates generated until"
            />
          </label>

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
                    <th>Certificate Type</th>
                    <th>Reference Number</th>
                    <th>Date Generated</th>
                    <th>Generated By</th>
                    <th>Format</th>
                    <th className="record-audit-actions-head">Actions</th>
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
                      <td>{formatAuditTimestamp(certificate.generated_at)}</td>
                      <td>{certificate.generated_by}</td>
                      <td>
                        <span className="record-audit-format">
                          {certificate.file_format}
                        </span>
                      </td>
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
                            className="record-audit-action-btn record-audit-action-muted"
                            onClick={() => openDetails(certificate)}
                            title="View certificate details"
                          >
                            <Eye size={14} />
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="record-audit-pagination">
              <span>
                Showing {firstResult}–{lastResult} of {filteredCertificates.length}
              </span>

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
