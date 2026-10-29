import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import EmptyState from "./EmptyState";
import FilterDropdown from "./FilterDropdown";
import LoadStateMessage from "./LoadStateMessage";
import AuditDetailsModal from "./AuditDetailsModal";

import { downloadRecordFile, getExportLogs } from "../api/auditHistoryApi";
import {
  AUDIT_PAGE_SIZE,
  distinctValues,
  employeeSummary,
  employeeSummaryTitle,
  filterExportLogs,
  formatAuditTimestamp,
  formatFileSize,
  paginate,
  sortNewestFirst,
} from "../utils/auditHistory";
import { showError, showSuccess } from "../utils/toast";

import "../styles/components/RecordAudit.css";

function pageWindow(currentPage, totalPages) {
  const pages = new Set([1, totalPages, currentPage]);
  if (currentPage > 1) pages.add(currentPage - 1);
  if (currentPage < totalPages) pages.add(currentPage + 1);

  return [...pages]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
}

export default function ExportLogs({ employeeId }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [exportedBy, setExportedBy] = useState("");
  const [dateExported, setDateExported] = useState("");
  const [page, setPage] = useState(1);

  const [details, setDetails] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadLogs = useCallback(
    async ({ silent = false } = {}) => {
      if (!employeeId) return;

      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const rows = await getExportLogs(employeeId);
        setLogs(sortNewestFirst(rows, (row) => row.exported_at));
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
    loadLogs();
  }, [loadLogs]);

  const actorOptions = useMemo(
    () => distinctValues(logs, (row) => row.exported_by),
    [logs],
  );

  const filteredLogs = useMemo(
    () =>
      filterExportLogs(logs, {
        search,
        exportedBy,
        date: dateExported,
      }),
    [logs, search, exportedBy, dateExported],
  );

  const {
    items: pageItems,
    currentPage,
    totalPages,
    firstResult,
    lastResult,
  } = paginate(filteredLogs, page, AUDIT_PAGE_SIZE);

  const hasFilters = Boolean(search || exportedBy || dateExported);

  const clearFilters = () => {
    setSearch("");
    setExportedBy("");
    setDateExported("");
    setPage(1);
  };

  const handleDownload = async (log) => {
    if (!log.file_retained) {
      showError(
        "The original file was not retained for this export. Generate a new export from the employee records instead.",
        { key: "export-logs" },
      );
      return;
    }

    setDownloadingId(log.export_log_id);

    try {
      await downloadRecordFile(
        `/export-logs/${log.export_log_id}/file`,
        log.file_name || `export-${log.export_log_id}`,
      );
      showSuccess("Export file downloaded successfully.", { key: "export-logs" });
    } catch {
      showError("Could not download the export file. Please try again.", {
        key: "export-logs",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const detailFields = details
    ? [
        {
          label: "Date and Time",
          value: formatAuditTimestamp(details.exported_at),
        },
        { label: "Exported By", value: details.exported_by },
        { label: "Export Type", value: details.export_type },
        { label: "Format", value: details.export_format },
        { label: "Employee Records", value: String(details.employee_count) },
        {
          label: "Data Included",
          value: (details.data_included || []).join(", ") || "—",
        },
        { label: "File Name", value: details.file_name || "—" },
        {
          label: "File Size",
          value: details.file_retained
            ? formatFileSize(details.file_size)
            : "Not retained",
        },
      ]
    : [];

  return (
    <div className="record-audit-wrapper">
      <div className="record-audit-panel">
        <div className="record-audit-header">
          <div>
            <h3>Export Logs</h3>
            <p>
              Audit trail of employee data exports that included this employee,
              with the exact retained file available to download again.
            </p>
          </div>

          <div className="record-audit-header-actions">
            <span className="record-audit-count">
              {logs.length} {logs.length === 1 ? "Export" : "Exports"}
            </span>

            <button
              type="button"
              className="record-audit-icon-btn"
              onClick={() => loadLogs({ silent: true })}
              disabled={loading || refreshing}
              title="Reload export logs"
              aria-label="Reload export logs"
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
              placeholder="Search type, employee, filename or exported by"
              aria-label="Search export logs"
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
            label="Exported By"
            value={exportedBy}
            onChange={(value) => {
              setExportedBy(value);
              setPage(1);
            }}
            options={actorOptions.map((value) => ({ value, label: value }))}
          />

          <label className="record-audit-date">
            <span>Date Exported</span>
            <input
              type="date"
              value={dateExported}
              onChange={(event) => {
                setDateExported(event.target.value);
                setPage(1);
              }}
              aria-label="Exports made on"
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
          <LoadStateMessage variant="loading" title="Loading export logs" />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Export logs unavailable"
            detail={error}
          />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No exports recorded yet"
            description="Exporting this employee's data — from the employee list or this profile — will record who exported it, what was included, and the file that was produced."
            compact
          />
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No exports match your filters"
            description="Clear the search or filters to see the recorded export activity."
            compact
          />
        ) : (
          <>
            <div className="record-audit-table-wrapper">
              <table className="record-audit-table">
                <thead>
                  <tr>
                    <th>Exported Data</th>
                    <th>Exported By</th>
                    <th>Date Exported</th>
                    <th>Employees Included</th>
                    <th className="record-audit-actions-head">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {pageItems.map((log) => (
                    <tr key={log.export_log_id}>
                      <td>
                        <span className="record-audit-primary">
                          {log.export_type}
                        </span>
                        <span
                          className="record-audit-mono record-audit-subtext"
                          title={log.file_name}
                        >
                          {log.file_name || "File not retained"}
                        </span>
                      </td>
                      <td>{log.exported_by}</td>
                      <td>{formatAuditTimestamp(log.exported_at)}</td>
                      <td>
                        <span className="record-audit-count-cell">
                          {log.employee_count}
                        </span>
                        <span
                          className="record-audit-subtext"
                          title={employeeSummaryTitle(log.employees)}
                        >
                          {employeeSummary(log.employees)}
                        </span>
                      </td>
                      <td>
                        <div className="record-audit-actions">
                          <button
                            type="button"
                            className="record-audit-action-btn record-audit-action-muted"
                            onClick={() => setDetails(log)}
                            title="View export details"
                          >
                            <Eye size={14} />
                            Details
                          </button>

                          <button
                            type="button"
                            className="record-audit-action-btn"
                            onClick={() => handleDownload(log)}
                            disabled={
                              !log.file_retained ||
                              downloadingId === log.export_log_id
                            }
                            title={
                              log.file_retained
                                ? "Download the exact file produced by this export"
                                : "The original file was not retained for this export"
                            }
                          >
                            <Download size={14} />
                            {!log.file_retained
                              ? "Not retained"
                              : downloadingId === log.export_log_id
                                ? "Preparing…"
                                : "Download Again"}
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
                Showing {firstResult}–{lastResult} of {filteredLogs.length}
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
          title={details.export_type}
          subtitle={`Exported ${formatAuditTimestamp(details.exported_at)}`}
          fields={detailFields}
          onClose={() => setDetails(null)}
          footer={
            <>
              <button
                type="button"
                className="record-audit-modal-btn"
                onClick={() => setDetails(null)}
              >
                Close
              </button>

              <button
                type="button"
                className="record-audit-modal-btn record-audit-modal-primary"
                onClick={() => handleDownload(details)}
                disabled={
                  !details.file_retained ||
                  downloadingId === details.export_log_id
                }
                title={
                  details.file_retained
                    ? "Download the stored export"
                    : "The original file was not retained"
                }
              >
                <Download size={14} />
                {details.file_retained ? "Download Again" : "File not retained"}
              </button>
            </>
          }
        >
          <div className="record-audit-detail-section">
            <h4>Employees Included</h4>
            {details.employees?.length ? (
              <ul className="record-audit-employee-list">
                {details.employees.map((employee, index) => (
                  <li key={`${employee.employee_id ?? "employee"}-${index}`}>
                    <span>{employee.employee_name}</span>
                    {employee.plantilla_item_no && (
                      <span className="record-audit-employee-item">
                        {employee.plantilla_item_no}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="record-audit-note">
                The employee records linked to this export are no longer in the
                active database.
              </p>
            )}
          </div>

          {details.file_retained ? (
            <p className="record-audit-note">
              This is the exact file produced by the export. Downloading it does
              not run the export again.
            </p>
          ) : (
            <p className="record-audit-note record-audit-warning">
              The original file was not retained for this export, so it cannot be
              downloaded again. Generate a new export from the employee records
              if another copy is needed.
            </p>
          )}
        </AuditDetailsModal>
      )}
    </div>
  );
}
