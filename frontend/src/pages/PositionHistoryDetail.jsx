import { useCallback, useEffect, useMemo, useState } from "react";
import usePermission from "../hooks/usePermission";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, History, Layers, Plus, Users } from "lucide-react";

import ConfirmDialog from "../components/ui/ConfirmDialog";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import PositionHistoryOverview from "../components/position-history/PositionHistoryOverview";
import PositionHistorySortMenu from "../components/position-history/PositionHistorySortMenu";
import PositionHistoryTable from "../components/position-history/PositionHistoryTable";
import PositionHolderFormModal from "../components/position-history/PositionHolderFormModal";
import PositionHolderViewModal from "../components/position-history/PositionHolderViewModal";
import {
  createManualHolder,
  deleteManualHolder,
  getPositionHistoryDetail,
  updateManualHolder,
} from "../api/positionHistoryApi";
import { mapHoldersForDisplay, mapPositionForDisplay } from "../utils/positionHistoryAdapter";
import { toUpperName } from "../utils/nameFormat";
import { formatSuffix } from "../utils/personnelName";
import { showError, showSuccess } from "../utils/toast";
import {
  SORT_DIRECTION,
  isManualHolder,
  sortHolders,
  summarizeHolders,
} from "../utils/positionHistory";
import {
  buildPositionHistoryRows,
  exportPositionHistoryPDF,
  exportPositionHistoryXLSX,
} from "../utils/positionHistoryExport";

import "../styles/pages/PositionHistoryDetail.css";

// The listing URL (filters included) is remembered so the back action restores
// the exact view even after a browser refresh.
const HISTORY_STORAGE_KEY = "positionHistory:listUrl";

function createEmptyForm() {
  return {
    firstName: "",
    middleName: "",
    lastName: "",
    suffixName: "",
    startDate: "",
    endDate: "",
  };
}

function holderToForm(holder) {
  return {
    firstName: holder.firstName || "",
    middleName: holder.middleName || "",
    lastName: holder.lastName || "",
    suffixName: holder.suffixName || "",
    holderName: holder.holderName || holder.fullName || "",
    startDate: holder.startDate || "",
    endDate: holder.endDate || "",
  };
}

export default function PositionHistoryDetail() {
  const { plantillaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [detail, setDetail] = useState(null);
  const [holders, setHolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortDirection, setSortDirection] = useState(SORT_DIRECTION.recent);
  const canAddManualHolder = usePermission("plantilla", "manualHolderCreate");
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [viewingRecord, setViewingRecord] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [exportPreview, setExportPreview] = useState(false);

  const load = useCallback(async () => {
    if (!plantillaId) return;
    setLoading(true);
    setError(null);

    try {
      const result = await getPositionHistoryDetail(plantillaId);
      setDetail(result);
      setHolders(mapHoldersForDisplay(result.holders, result.position));
    } catch (err) {
      setDetail(null);
      setHolders([]);
      setError(err.message || "Could not load this position history.");
    } finally {
      setLoading(false);
    }
  }, [plantillaId]);

  useEffect(() => {
    // The loader owns its loading/error state; this is the mount/fetch trigger.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // The detail URL carries the listing's query string, so a fresh load (or a
  // direct link) can still return to the exact filtered listing.
  const listUrl = useMemo(() => {
    if (location.state?.listUrl) return location.state.listUrl;
    try {
      const stored = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (stored) return stored;
    } catch {
      // Storage is a convenience only; the query string below is enough.
    }
    return `/position-history${location.search || ""}`;
  }, [location.state, location.search]);

  const position = useMemo(
    () => mapPositionForDisplay(detail?.position || {}),
    [detail],
  );
  const orderedHolders = useMemo(
    () => sortHolders(holders, sortDirection),
    [holders, sortDirection],
  );
  const summary = useMemo(() => summarizeHolders(holders), [holders]);

  const openAddForm = () => {
    setEditingRecord(null);
    setFormOpen(true);
  };

  const openEditForm = (holder) => {
    if (!isManualHolder(holder)) return;
    setEditingRecord(holder);
    setFormOpen(true);
  };

  const handleDrawerSave = async (payload) => {
    if (!viewingRecord?.manualHolderId) return;
    try {
      await updateManualHolder(plantillaId, viewingRecord.manualHolderId, payload);
      showSuccess("Previous position holder updated.", { key: "position-history" });
      await load();
    } catch (err) {
      showError(err.message || "Could not update the previous position holder.", {
        key: "position-history",
      });
      throw err;
    }
  };

  const closeForm = useCallback(() => {
    setFormOpen(false);
    setEditingRecord(null);
  }, []);

  const handleFormSubmit = async (values) => {
    const payload = {
      firstName: toUpperName(values.firstName),
      middleName: toUpperName(values.middleName),
      lastName: toUpperName(values.lastName),
      suffixName: formatSuffix(values.suffixName),
      holderName: toUpperName(values.holderName),
      startDate: values.startDate || null,
      endDate: values.endDate || null,
    };

    try {
      if (editingRecord) {
        await updateManualHolder(plantillaId, editingRecord.manualHolderId, payload);
        showSuccess("Previous position holder updated.", { key: "position-history" });
      } else {
        await createManualHolder(plantillaId, payload);
        showSuccess("Previous position holder added.", { key: "position-history" });
      }
      closeForm();
      await load();
    } catch (err) {
      showError(err.message || "Could not save the previous position holder.", {
        key: "position-history",
      });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || !isManualHolder(deleteTarget)) {
      setDeleteTarget(null);
      return;
    }

    try {
      await deleteManualHolder(plantillaId, deleteTarget.manualHolderId);
      setDeleteTarget(null);
      showSuccess("Previous position holder removed.", { key: "position-history" });
      await load();
    } catch (err) {
      showError(err.message || "Could not remove the previous position holder.", {
        key: "position-history",
      });
    }
  };

  const sortNote =
    sortDirection === SORT_DIRECTION.recent
      ? "Records are automatically arranged by service period (newest to oldest)."
      : "Records are automatically arranged by service period (oldest to newest).";


  // Export preview: shows the file before it is downloaded.
  const exportPreviewKey = useMemo(
    () => JSON.stringify(buildPositionHistoryRows(orderedHolders)),
    [orderedHolders],
  );

  const buildExportPdf = () =>
    exportPositionHistoryPDF(orderedHolders, position, { save: false });

  const downloadExportPdf = () =>
    exportPositionHistoryPDF(orderedHolders, position);

  const buildExportXlsx = async () => {
    const { headers, rows } = buildPositionHistoryRows(orderedHolders);
    return { sheets: [{ name: "Position History", rows: [headers, ...rows], startRow: 1 }] };
  };

  const downloadExportXlsx = () =>
    exportPositionHistoryXLSX(orderedHolders, position);

  return (
    <>
      <Helmet>
        <title>{`${position.positionTitle || "Position"} — Position History | DOTr Human Resource Information System`}</title>
      </Helmet>

      {loading ? (
        <PageLoader message="Loading position history..." />
      ) : error ? (
        <LoadStateMessage
          variant="error"
          title="Couldn't load this position history"
          detail={error}
        />
      ) : (
        <div className="phd-page">
          <header className="phd-header">
            <div className="phd-header-title">
              <span className="phd-header-icon" aria-hidden="true">
                <Layers size={20} />
              </span>
              <div className="phd-header-text">
                <h1>Position Title History</h1>
              </div>
            </div>

            <button type="button" className="phd-back-btn" onClick={() => navigate(listUrl)}>
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Positions
            </button>
          </header>

          <PositionHistoryOverview position={position} />

          <section className="phd-history" aria-labelledby="phd-history-heading">
            <div className="phd-history-head">
              <div className="phd-history-heading">
                <span className="phd-section-icon" aria-hidden="true">
                  <History size={18} />
                </span>
                <div className="phd-history-heading-text">
                  <h2 id="phd-history-heading">Position History</h2>
                  <p className="phd-history-sub">
                    Chronological list of position holders for this plantilla position.
                  </p>
                </div>
              </div>

              <div className="phd-tools">
                <button type="button" className="phd-add-btn" onClick={openAddForm} disabled={!canAddManualHolder}>
                <Plus size={15} aria-hidden="true" />
                Add Previous Position Holder
              </button>

                <PositionHistorySortMenu value={sortDirection} onChange={setSortDirection} />

                <button
                  type="button"
                  className="phd-tool-btn"
                  onClick={() => setExportPreview(true)}
                  disabled={orderedHolders.length === 0}
                >
                  Export
                </button>
              </div>
            </div>

            <div className="phd-summary-row">
              <span className="phd-pill is-blue">
                <Users size={14} aria-hidden="true" />
                <strong>{detail?.counts?.totalHolders ?? summary.total}</strong> Total Incumbents
              </span>

              <span className="phd-pill">
                <History size={14} aria-hidden="true" />
                <strong>{summary.previous}</strong>{" "}
                {summary.previous === 1 ? "Former Incumbent" : "Former Incumbents"}
              </span>

              <p className="phd-sort-note">{sortNote}</p>
            </div>

            <PositionHistoryTable
              holders={orderedHolders}
              onView={setViewingRecord}
              onEdit={openEditForm}
              onDelete={setDeleteTarget}
            />
          </section>
        </div>
      )}

      {formOpen && (
        <PositionHolderFormModal
          mode={editingRecord ? "edit" : "add"}
          initialValues={editingRecord ? holderToForm(editingRecord) : createEmptyForm(position)}
          position={position}
          onClose={closeForm}
          onSubmit={handleFormSubmit}
        />
      )}

      {viewingRecord && (
        <PositionHolderViewModal
          holder={viewingRecord}
          position={position}
          onClose={() => setViewingRecord(null)}
          onSave={handleDrawerSave}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove this previous position holder?"
        message="This removes only the manually entered historical record. The current holder and employee records are not affected."
        subject={deleteTarget?.fullName}
        confirmLabel="Remove Holder"
        danger
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      {exportPreview && (
        <ExportPreviewModal
          title="Export Position Title History"
          formats={["pdf", "xlsx"]}
          formatHints={{
            pdf: "Print-ready table on the official letterhead",
            xlsx: "Excel workbook of the rows in view",
          }}
          previewKey={exportPreviewKey}
          buildPdf={buildExportPdf}
          buildXlsxPreview={buildExportXlsx}
          onDownload={{ pdf: downloadExportPdf, xlsx: downloadExportXlsx }}
          onClose={() => setExportPreview(false)}
          successMessage="Position history exported successfully."
          errorMessage="Could not export the Position History. Please try again."
        />
      )}
    </>
  );
}
