import { useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, History, Layers, Plus, Users } from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import ExportMenu from "../components/ExportMenu";
import PositionHistoryOverview from "../components/position-history/PositionHistoryOverview";
import PositionHistorySortMenu from "../components/position-history/PositionHistorySortMenu";
import PositionHistoryTable from "../components/position-history/PositionHistoryTable";
import PositionHolderFormModal from "../components/position-history/PositionHolderFormModal";
import PositionHolderViewModal from "../components/position-history/PositionHolderViewModal";
import { MOCK_POSITION_HISTORY } from "../data/positionHistoryDetail";
import { toUpperName } from "../utils/nameFormat";
import { showSuccess, showToast } from "../utils/toast";
import {
  SORT_DIRECTION,
  isManualHolder,
  sortHolders,
  summarizeHolders,
} from "../utils/positionHistory";
import {
  exportPositionHistoryPDF,
  exportPositionHistoryXLSX,
} from "../utils/positionHistoryExport";

import "../styles/pages/PositionHistoryDetail.css";

// The listing URL (filters included) is remembered so the back action restores
// the exact view even after a browser refresh.
const HISTORY_STORAGE_KEY = "positionHistory:listUrl";

const POSITION = MOCK_POSITION_HISTORY.position;

const EXPORT_ERROR = "Could not export the Position History. Please try again.";

function createEmptyForm() {
  return {
    fullName: "",
    positionTitle: POSITION.positionTitle,
    employmentStatus: POSITION.employmentStatus,
    startDate: "",
    endDate: "",
    remarks: "",
  };
}

function holderToForm(holder) {
  return {
    fullName: holder.fullName || "",
    positionTitle: holder.positionTitle || "",
    employmentStatus: holder.employmentStatus || "",
    startDate: holder.startDate || "",
    endDate: holder.endDate || "",
    remarks: holder.remarks || "",
  };
}

export default function PositionHistoryDetail() {
  const navigate = useNavigate();
  const location = useLocation();

  // Local, frontend-only records seeded from the isolated mock module. Nothing
  // is written to the backend from this page.
  const [holders, setHolders] = useState(() =>
    MOCK_POSITION_HISTORY.holders.map((holder) => ({ ...holder })),
  );
  const [sortDirection, setSortDirection] = useState(SORT_DIRECTION.recent);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [viewingRecord, setViewingRecord] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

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

  const closeForm = useCallback(() => {
    setFormOpen(false);
    setEditingRecord(null);
  }, []);

  const handleFormSubmit = (values) => {
    const normalized = {
      ...values,
      fullName: toUpperName(values.fullName),
      positionTitle: toUpperName(values.positionTitle),
    };

    if (editingRecord) {
      setHolders((previous) =>
        previous.map((holder) =>
          holder.id === editingRecord.id ? { ...holder, ...normalized } : holder,
        ),
      );
      showSuccess("Previous position holder updated.", { key: "position-history" });
    } else {
      setHolders((previous) => [
        ...previous,
        {
          id: `manual-${Date.now()}`,
          ...normalized,
          type: "previous",
          source: "Manual / Historical Record",
        },
      ]);
      showSuccess("Previous position holder added.", { key: "position-history" });
    }

    closeForm();
  };

  const handleDeleteConfirm = () => {
    // The automatically detected current holder can never be removed here.
    if (!deleteTarget || !isManualHolder(deleteTarget)) {
      setDeleteTarget(null);
      return;
    }

    setHolders((previous) => previous.filter((holder) => holder.id !== deleteTarget.id));
    setDeleteTarget(null);
    showSuccess("Previous position holder removed.", { key: "position-history" });
  };

  const sortNote =
    sortDirection === SORT_DIRECTION.recent
      ? "Records are automatically arranged by service period (newest to oldest)."
      : "Records are automatically arranged by service period (oldest to newest).";

  // The exported file carries exactly the rows on screen (sorting included).
  const runExport = async (exporter, label) => {
    try {
      const result = await exporter();
      // A dismissed save dialog writes nothing, so it must not report success.
      if (result === null || result === "canceled" || result === "failed") return;
      showSuccess(`${label} exported successfully.`, { key: "position-history-export" });
    } catch (error) {
      console.error("Position history export failed:", error);
      showToast(EXPORT_ERROR, { type: "error", key: "position-history-export" });
    }
  };

  const exportCategories = [
    {
      id: "xlsx",
      label: "Excel (.xlsx)",
      description: `${orderedHolders.length} holder row${
        orderedHolders.length === 1 ? "" : "s"
      } in view`,
      disabled: orderedHolders.length === 0,
      onClick: () =>
        runExport(() => exportPositionHistoryXLSX(orderedHolders, POSITION), "Excel file"),
    },
    {
      id: "pdf",
      label: "PDF (.pdf)",
      description: "Print-ready table on the official letterhead",
      disabled: orderedHolders.length === 0,
      onClick: () =>
        runExport(() => exportPositionHistoryPDF(orderedHolders, POSITION), "PDF"),
    },
  ];

  return (
    <>
      <Helmet>
        <title>{`${POSITION.positionTitle} — Position History | DOTr Human Resource Information System`}</title>
      </Helmet>

      <div className="phd-page">
        <header className="phd-header">
          <div className="phd-header-title">
            <span className="phd-header-icon" aria-hidden="true">
              <Layers size={20} />
            </span>
            <div className="phd-header-text">
              <h1>Position Title History</h1>
              <p className="phd-header-sub">
                Detailed history of position holders for a specific plantilla position.
              </p>
            </div>
          </div>

          <button type="button" className="phd-back-btn" onClick={() => navigate(listUrl)}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Plantilla Positions
          </button>
        </header>

        <PositionHistoryOverview position={POSITION} />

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
              <button type="button" className="phd-add-btn" onClick={openAddForm}>
                <Plus size={15} aria-hidden="true" />
                Add Previous Position Holder
              </button>

              <PositionHistorySortMenu value={sortDirection} onChange={setSortDirection} />

              <ExportMenu label="Export" categories={exportCategories} />
            </div>
          </div>

          <div className="phd-summary-row">
            <span className="phd-pill is-blue">
              <Users size={14} aria-hidden="true" />
              <strong>{summary.total}</strong> Total Holders
            </span>

            <span className="phd-pill">
              <History size={14} aria-hidden="true" />
              <strong>{summary.previous}</strong>{" "}
              {summary.previous === 1 ? "Previous Holder" : "Previous Holders"}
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

      {formOpen && (
        <PositionHolderFormModal
          mode={editingRecord ? "edit" : "add"}
          initialValues={editingRecord ? holderToForm(editingRecord) : createEmptyForm()}
          onClose={closeForm}
          onSubmit={handleFormSubmit}
        />
      )}

      {viewingRecord && (
        <PositionHolderViewModal
          holder={viewingRecord}
          onClose={() => setViewingRecord(null)}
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
    </>
  );
}
