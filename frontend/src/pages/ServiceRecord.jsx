import { useState, useEffect, useCallback, useRef } from "react";
import { Helmet } from "react-helmet-async";
import { Plus } from "lucide-react";

import usePermission from "../hooks/usePermission";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/service-records/ServiceRecordTable";
import AddServiceRecordForm from "../components/service-records/AddServiceRecordForm";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import {
  addPreviousServiceRecord,
  getServiceRecordHistory,
  getServiceRecordSeparation,
  getSuspensions,
} from "../api/employeeApi";
import { buildSeparationDetails } from "../utils/separationDetails";

export default function ServiceRecord({
  employeeId,
  employeeName,
  refreshKey,
  onUpdated,
  onGoToSuspensions,
  // Archived/trashed profiles show the stored ledger without write actions.
  readOnly = false,
  suspensionRestricted = false,
  suspensionStart = null,
  openAdd = false,
  onAddOpened,
}) {
  const canAddServiceRecord = usePermission("employees", "serviceRecordsAdd");
  const writeRestricted = readOnly || suspensionRestricted || !canAddServiceRecord;
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPreviousServiceForm, setShowPreviousServiceForm] = useState(false);
  // End-of-service details saved by the Add Service Record form (null = none).
  const [separation, setSeparation] = useState(null);
  // Full suspension history — each row gets its own dedicated table row, and
  // its service_record_id hides the backend's mirrored copy from the list of
  // appointments below.
  const [suspensionRecords, setSuspensionRecords] = useState([]);

  // The visibility poll and realtime reconnects re-run this loader with the
  // same id. Revalidate in the background: keep the rows (and the table's
  // local edit/selection state) on screen; only a new employee clears them.
  const requestedEmployeeIdRef = useRef(null);
  const suspensionEmployeeIdRef = useRef(null);

  const loadRecords = useCallback(async (id) => {
    const firstLoad = requestedEmployeeIdRef.current !== id;
    if (firstLoad) {
      requestedEmployeeIdRef.current = id;
      setRecords([]);
      setLoading(true);
    }
    setError(null);
    try {
      const data = await getServiceRecordHistory(id);
      if (requestedEmployeeIdRef.current !== id) return; // employee changed mid-fetch
      const rows = Array.isArray(data) ? data : [];
      // Defensive de-duplication by the stable service_record_id: the table
      // never shows/appends the same entry twice, while multiple legitimate
      // records (including several suspensions) keep their own ids.
      const seen = new Set();
      setRecords(
        rows.filter((record) => {
          const key = record?.service_record_id;
          if (key === null || key === undefined) return true;
          if (seen.has(String(key))) return false;
          seen.add(String(key));
          return true;
        }),
      );
    } catch (err) {
      if (requestedEmployeeIdRef.current !== id) return;
      // A failed background refresh keeps the last known rows on screen.
      if (firstLoad) setError(err.message);
    } finally {
      if (firstLoad && requestedEmployeeIdRef.current === id) setLoading(false);
    }
  }, []);

  // Supplementary fetch: a failure here must not block the record table.
  const loadSeparation = useCallback(async (id) => {
    try {
      const result = await getServiceRecordSeparation(id);
      setSeparation(result?.separation || null);
    } catch {
      // Keep whatever was last known; the section simply stays stale.
    }
  }, []);

  // Supplementary fetch: the full suspension history drives the dedicated
  // rows and the status keyed by the backend's service_record_id link. Only a
  // change of employee clears them, so refreshKey revalidates without flicker.
  const loadSuspensionStatuses = useCallback(async (id) => {
    const firstLoad = suspensionEmployeeIdRef.current !== id;
    if (firstLoad) {
      suspensionEmployeeIdRef.current = id;
      setSuspensionRecords([]);
    }
    try {
      const rows = await getSuspensions(id);
      if (suspensionEmployeeIdRef.current !== id) return;
      setSuspensionRecords(Array.isArray(rows) ? rows : []);
    } catch {
      if (suspensionEmployeeIdRef.current !== id) return;
      setSuspensionRecords([]);
    }
  }, []);

  useEffect(() => {
    if (!employeeId) return;
    // Switching employees must not show the previous employee's details.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear the prior employee's separation details
    setSeparation(null);
    loadRecords(employeeId);
    loadSeparation(employeeId);
    // refreshKey is bumped after suspension actions, so a completed suspension
    // updates this table without a manual reload.
    loadSuspensionStatuses(employeeId);
  }, [employeeId, refreshKey, loadRecords, loadSeparation, loadSuspensionStatuses]);

  useEffect(() => {
    if (openAdd && !writeRestricted) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- consume the profile's add-service-record request
      setShowPreviousServiceForm(true);
      onAddOpened?.();
    }
  }, [openAdd, writeRestricted, onAddOpened]);

  useEffect(() => {
    if (suspensionRestricted) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- close the write dialog when suspension becomes active
      setShowPreviousServiceForm(false);
      onAddOpened?.();
    }
  }, [suspensionRestricted, onAddOpened]);

  // Table edits (designation/status/salary of the current record) change the
  // employee's current appointment details too, so the Personal Information
  // cards must refresh — mirrors how adds, deletes, and promotions notify.
  const handleRecordsUpdated = () => {
    loadRecords(employeeId);
    onUpdated?.();
  };

  const handlePreviousServiceSubmit = async (recordData) => {
    if (writeRestricted) return;
    await addPreviousServiceRecord(employeeId, recordData);
    await loadRecords(employeeId);
    onUpdated?.();
  };

  const handleRecordDeleted = (serviceRecordId) => {
    setRecords((previous) => previous.filter(
      (record) => record.service_record_id !== serviceRecordId,
    ));
    onUpdated?.();
  };

  const handleRecordsDeleted = (serviceRecordIds) => {
    const deletedSet = new Set(serviceRecordIds);
    setRecords((previous) => previous.filter(
      (record) => !deletedSet.has(record.service_record_id),
    ));
    onUpdated?.();
  };

  const separationDisplay = buildSeparationDetails(separation);

  // A suspension mirror is a service_record row, but it is not an appointment:
  // show it only as its dedicated suspension row. The Original Appointment is
  // never hidden, even if a legacy suspension was linked to it.
  const suspensionRecordIds = new Set(
    suspensionRecords
      .map((item) => item?.service_record_id)
      .filter((id) => id !== null && id !== undefined)
      .map(String),
  );
  // A mirrored row is suspension-managed as soon as the history row carries
  // its suspension link (the backend exposes it on the mirrored service_record
  // rows themselves) — not only once the separate suspension history resolves.
  // Classify before rendering so a suspension never flashes as a regular
  // appointment row while the supplementary fetch is still in flight.
  const appointmentRecords = records.filter((record) => {
    const isManagedBySuspension =
      suspensionRecordIds.has(String(record.service_record_id)) ||
      Boolean(Number(record?.suspension_id));
    return Number(record.is_original_appointment) > 0 || !isManagedBySuspension;
  });

  return (
    <>
      <Helmet>
        <title>
          Service Record | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="service-record-tab">
        <div className="service-record-panel">
          <div className="service-record-header">
            <div className="service-record-heading">
              <h3>Service Record</h3>
            </div>
            {!readOnly && (
              <span
                className={suspensionRestricted ? "suspension-disabled-action-wrapper" : undefined}
                title={suspensionRestricted
                  ? "Action unavailable: This employee is currently under suspension."
                  : undefined}
              >
                <button
                  type="button"
                  className={`service-record-add-button${suspensionRestricted ? " suspension-action-disabled" : ""}`}
                  onClick={() => {
                    if (writeRestricted) return;
                    setShowPreviousServiceForm(true);
                  }}
                  disabled={writeRestricted}
                  title={suspensionRestricted
                    ? "Action unavailable: This employee is currently under suspension."
                    : undefined}
                >
                  <Plus size={17} />
                  Add Service Record
                </button>
              </span>
            )}
          </div>

          {loading && records.length === 0 ? (
            <LoadStateMessage
              variant="loading"
              title="Loading service records..."
            />
          ) : error ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load service records"
              detail={error}
            />
          ) : (
            <ServiceRecordTable
              records={appointmentRecords}
              employeeId={employeeId}
              separationDetails={separationDisplay}
              suspensionRecords={suspensionRecords}
              onSeparationChanged={() => loadSeparation(employeeId)}
              onUpdated={handleRecordsUpdated}
              onDeleted={handleRecordDeleted}
              onDeletedIds={handleRecordsDeleted}
              onAdd={() => setShowPreviousServiceForm(true)}
              onGoToSuspensions={onGoToSuspensions}
              readOnly={readOnly}
              suspensionRestricted={suspensionRestricted}
              suspensionStart={suspensionStart}
            />
          )}
        </div>
      </div>

      {showPreviousServiceForm && !writeRestricted && (
        <AddServiceRecordForm
          employeeId={employeeId}
          employeeName={employeeName}
          onClose={() => {
            setShowPreviousServiceForm(false);
            // Closing the form may follow a save or a removal of the
            // end-of-service details, so re-read them here.
            loadSeparation(employeeId);
          }}
          onSubmit={handlePreviousServiceSubmit}
          hasExistingOriginal={appointmentRecords.some((record) => Number(record.is_original_appointment))}
        />
      )}
    </>
  );
}
