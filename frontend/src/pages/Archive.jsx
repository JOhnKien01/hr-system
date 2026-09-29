import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, Search, X } from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ContractServiceTable from "../components/ContractofServiceTable";

import { getArchivedEmployees, restoreEmployee } from "../api/recordStateApi";
import { getArchivedContracts } from "../api/contractApi";

import "../styles/pages/Archive.css";

const TABS = [
  {
    key: "employee",
    label: "Employees",
    icon: Building2,
  },
  {
    key: "contract",
    label: "Contract of Service",
    icon: Briefcase,
  },
];

export default function ArchivePage() {
  const [activeTab, setActiveTab] = useState("employee");

  const [search, setSearch] = useState("");

  // ── DB-backed archived employees (official records) ──
  const [dbEmployees, setDbEmployees] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [dbError, setDbError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // ── DB-backed archived contracts ──
  const [dbContracts, setDbContracts] = useState([]);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState(null);

  const [recordToRestore, setRecordToRestore] = useState(null);

  const [restoreResult, setRestoreResult] = useState(null);

  // Load archived employees from the database.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getArchivedEmployees();
        if (!cancelled) {
          setDbEmployees(data);
          setDbError(null);
        }
      } catch (err) {
        if (!cancelled) setDbError(err.message);
      } finally {
        if (!cancelled) setDbLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  // Load archived contracts from the database.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getArchivedContracts();
        if (!cancelled) {
          setDbContracts(data);
          setContractError(null);
        }
      } catch (err) {
        if (!cancelled) setContractError(err.message);
      } finally {
        if (!cancelled) setContractLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const isEmployeeTab = activeTab === "employee";

  // Each tab feeds its own table shape from its own endpoint.
  const records = isEmployeeTab ? dbEmployees : dbContracts;
  const loading = isEmployeeTab ? dbLoading : contractLoading;

  const counts = {
    employee: dbEmployees.length,
    contract: dbContracts.length,
  };

  const visibleRecords = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return records.filter((record) => {
      if (!searchValue) return true;

      return (
        record.full_name?.toLowerCase().includes(searchValue) ||
        record.plantilla_item_no?.toLowerCase().includes(searchValue) ||
        record.position_title?.toLowerCase().includes(searchValue) ||
        record.employment_status_name?.toLowerCase().includes(searchValue)
      );
    });
  }, [records, search]);

  // ── RESTORE — both tabs flip the server-side state back to Active. ──
  const confirmRestore = async () => {
    if (!recordToRestore) return;

    const target = recordToRestore;

    try {
      await restoreEmployee(target.employee_id, "archive");

      if (isEmployeeTab) {
        setDbEmployees((current) =>
          current.filter(
            (record) =>
              String(record.employee_id) !== String(target.employee_id),
          ),
        );
        setRefreshKey((key) => key + 1); // refresh counts on next mount too
      } else {
        setDbContracts((current) =>
          current.filter(
            (record) =>
              String(record.employee_id) !== String(target.employee_id),
          ),
        );
      }

      setRecordToRestore(null);
      setRestoreResult(target.full_name || "The record");
    } catch (err) {
      setRecordToRestore(null);
      setRestoreResult(null);
      alert(`Failed to restore: ${err.message}`);
    }
  };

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
            Records removed from the active lists but preserved as historical
            data. Restoring a record returns it to its original page.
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
            TABLES — both tabs are database-backed. The Employee
            tab reuses the Employees table with the archive
            variant; the Contract tab reuses the Contract of
            Service table with the same variant.
        ================================================= */}

        {isEmployeeTab ? (
          dbError ? (
            <p className="no-data" style={{ padding: 24 }}>
              Failed to load archived employees: {dbError}
            </p>
          ) : (
            <EmployeeTable
              columns={employeeColumns}
              data={visibleRecords}
              loading={dbLoading}
              emptyMessage={
                search
                  ? "No archived records match your search."
                  : "No archived records yet."
              }
              variant="archive"
              onRestore={(record) => setRecordToRestore(record)}
            />
          )
        ) : contractError ? (
          <p className="no-data" style={{ padding: 24 }}>
            Failed to load archived contracts: {contractError}
          </p>
        ) : (
          <ContractServiceTable
            data={visibleRecords}
            loading={loading}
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
