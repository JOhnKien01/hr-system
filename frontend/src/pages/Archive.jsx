import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, Search, X } from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ContractServiceTable from "../components/ContractofServiceTable";

import {
  ARCHIVE_TYPES,
  addRestoredRecord,
  getArchivedRecords,
  removeArchivedRecord,
} from "../utils/archiveStore";

import "../styles/pages/Archive.css";

const TABS = [
  {
    key: ARCHIVE_TYPES.EMPLOYEE,
    label: "Employees",
    icon: Building2,
  },
  {
    key: ARCHIVE_TYPES.CONTRACT,
    label: "Contract of Service",
    icon: Briefcase,
  },
];

export default function ArchivePage() {
  const [activeTab, setActiveTab] = useState(ARCHIVE_TYPES.EMPLOYEE);

  const [search, setSearch] = useState("");

  // Loaded once into state so restoring a record updates the
  // table immediately instead of re-reading storage every render.
  const [records, setRecords] = useState(() => getArchivedRecords());

  const [recordToRestore, setRecordToRestore] = useState(null);

  const [restoreResult, setRestoreResult] = useState(null);

  const employeeCount = records.filter(
    (record) => record.archive_type === ARCHIVE_TYPES.EMPLOYEE,
  ).length;

  const contractCount = records.filter(
    (record) => record.archive_type === ARCHIVE_TYPES.CONTRACT,
  ).length;

  const counts = {
    [ARCHIVE_TYPES.EMPLOYEE]: employeeCount,
    [ARCHIVE_TYPES.CONTRACT]: contractCount,
  };

  const visibleRecords = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return records
      .filter((record) => record.archive_type === activeTab)
      .filter((record) => {
        if (!searchValue) return true;

        return (
          record.full_name?.toLowerCase().includes(searchValue) ||
          record.plantilla_item_no?.toLowerCase().includes(searchValue) ||
          record.position_title?.toLowerCase().includes(searchValue) ||
          record.employment_status_name?.toLowerCase().includes(searchValue)
        );
      });
  }, [records, activeTab, search]);

  const confirmRestore = () => {
    if (!recordToRestore) return;

    // Move the snapshot into the restored list so the active pages
    // (Employees / Contract of Service) can put the record back into
    // their tables — the backend has no un-delete endpoint, so the
    // snapshot is the source of truth for restored records.
    addRestoredRecord(
      recordToRestore.archive_type,
      recordToRestore,
    );

    removeArchivedRecord(
      recordToRestore.archive_type,
      recordToRestore.employee_id,
    );

    setRecords((current) =>
      current.filter(
        (record) =>
          !(
            record.archive_type === recordToRestore.archive_type &&
            String(record.employee_id) ===
              String(recordToRestore.employee_id)
          ),
      ),
    );

    setRecordToRestore(null);

    setRestoreResult(recordToRestore.full_name || "The record");
  };

  const isEmployeeTab = activeTab === ARCHIVE_TYPES.EMPLOYEE;

  // ==============================================
  // EMPLOYEE TABLE COLUMNS
  //
  // Same columns as the Employees page (which feeds
  // EmployeeTable), minus the select column — the
  // archive table is read-only except for Restore.
  // ==============================================

  const employeeColumns = [
    {
      key: "plantilla_item_no",
      label: "Plantilla Item Number",
    },

    {
      key: "position_title",
      label: "Position Title",
    },

    {
      key: "full_name",
      label: "Full Name",
    },

    {
      key: "operating_unit_name",
      label: "Operating Unit",
    },

    {
      key: "place_name",
      label: "Place of Assignment",
    },
  ];

  return (
    <>
      <Helmet>
        <title>Archive | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="archive-page-shell">
        {/* =================================================
            PAGE HEADER
        ================================================= */}

        <div className="archive-page-header">
          <h1 className="archive-page-title">
            <span>Archive</span>

            <span className="archive-total-number">{records.length}</span>
          </h1>

          <p className="archive-page-description">
            Records removed from the active lists. Restoring a record returns it
            to its original page.
          </p>
        </div>

        {/* =================================================
            TABS
        ================================================= */}

        <div className="archive-tabs" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`archive-tab${isActive ? " active" : ""}`}
                onClick={() => {
                  setActiveTab(tab.key);
                  setSearch("");
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
                <span className="archive-tab-count">{counts[tab.key]}</span>
              </button>
            );
          })}
        </div>

        {/* =================================================
            TOOLBAR
        ================================================= */}

        <div className="archive-toolbar">
          <div className="archive-search-wrap">
            <Search size={16} className="archive-search-icon" />

            <input
              type="text"
              className="archive-search"
              placeholder={
                isEmployeeTab
                  ? "Search by name or item number"
                  : "Search by name"
              }
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button
                type="button"
                className="archive-search-clear"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* =================================================
            TABLES — reuse the active pages' table components
            with an archive variant: same layout, plus a Date
            Archived column and a Restore action.
        ================================================= */}

        {isEmployeeTab ? (
          <EmployeeTable
            columns={employeeColumns}
            data={visibleRecords}
            loading={false}
            emptyMessage={
              search
                ? "No archived records match your search."
                : "No archived records yet."
            }
            variant="archive"
            onRestore={(record) => setRecordToRestore(record)}
          />
        ) : (
          <ContractServiceTable
            data={visibleRecords}
            loading={false}
            emptyMessage={
              search
                ? "No archived records match your search."
                : "No archived records yet."
            }
            variant="archive"
            onRestore={(record) => setRecordToRestore(record)}
          />
        )}
      </div>

      {/* =====================================================
          RESTORE CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(recordToRestore)}
        title="Restore this record?"
        message={
          recordToRestore
            ? `${recordToRestore.full_name || "This record"} will be returned to the active list.`
            : ""
        }
        confirmLabel="Restore"
        cancelLabel="Cancel"
        danger={false}
        onConfirm={confirmRestore}
        onCancel={() => setRecordToRestore(null)}
      />

      {/* =====================================================
          RESTORE RESULT
      ===================================================== */}

      <SuccessModal
        open={Boolean(restoreResult)}
        title="Record Restored"
        message={`${restoreResult} has been returned to the active list.`}
        autoCloseMs={2000}
        onClose={() => setRestoreResult(null)}
      />
    </>
  );
}
