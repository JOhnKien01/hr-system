import { useState, useEffect, useCallback } from "react";
import { Helmet } from "react-helmet-async";
import { Plus } from "lucide-react";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";
import AddServiceRecordForm from "../components/AddServiceRecordForm";
import LoadStateMessage from "../components/LoadStateMessage";
import {
  addPreviousServiceRecord,
  getServiceRecordHistory,
  getServiceRecordSeparation,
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
  openAdd = false,
  onAddOpened,
}) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPreviousServiceForm, setShowPreviousServiceForm] = useState(false);
  // End-of-service details saved by the Add Service Record form (null = none).
  const [separation, setSeparation] = useState(null);

  const loadRecords = useCallback(async (id) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getServiceRecordHistory(id);
      setRecords(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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

  useEffect(() => {
    if (!employeeId) return;
    // Switching employees must not show the previous employee's details.
    setSeparation(null);
    loadRecords(employeeId);
    loadSeparation(employeeId);
  }, [employeeId, refreshKey, loadRecords, loadSeparation]);

  useEffect(() => {
    if (openAdd && !readOnly) {
      setShowPreviousServiceForm(true);
      onAddOpened?.();
    }
  }, [openAdd, readOnly, onAddOpened]);

  // Table edits (designation/status/salary of the current record) change the
  // employee's current appointment details too, so the Personal Information
  // cards must refresh — mirrors how adds, deletes, and promotions notify.
  const handleRecordsUpdated = () => {
    loadRecords(employeeId);
    onUpdated?.();
  };

  const handlePreviousServiceSubmit = async (recordData) => {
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
              <p>Appointments, promotions, salary and station changes in one audited history.</p>
            </div>
            {!readOnly && (
              <button
                type="button"
                className="service-record-add-button"
                onClick={() => setShowPreviousServiceForm(true)}
              >
                <Plus size={17} />
                Add Service Record
              </button>
            )}
          </div>

          {loading ? (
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
              records={records}
              employeeId={employeeId}
              separationDetails={separationDisplay}
              onSeparationChanged={() => loadSeparation(employeeId)}
              onUpdated={handleRecordsUpdated}
              onDeleted={handleRecordDeleted}
              onDeletedIds={handleRecordsDeleted}
              onAdd={() => setShowPreviousServiceForm(true)}
              onGoToSuspensions={onGoToSuspensions}
              readOnly={readOnly}
            />
          )}
        </div>
      </div>

      {showPreviousServiceForm && !readOnly && (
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
          hasExistingOriginal={records.some((record) => Number(record.is_original_appointment))}
        />
      )}
    </>
  );
}
