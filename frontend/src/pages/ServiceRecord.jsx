import { useState, useEffect, useCallback } from "react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";
import AddServiceRecordForm from "../components/AddServiceRecordForm";
import LoadStateMessage from "../components/LoadStateMessage";
import { addPreviousServiceRecord, getServiceRecordHistory } from "../api/employeeApi";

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

  useEffect(() => {
    if (!employeeId) return;
    loadRecords(employeeId);
  }, [employeeId, refreshKey, loadRecords]);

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

  return (
    <>
      <Helmet>
        <title>
          Service Record | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="page-shell service-record-page-shell">

        <div className="service-record-card">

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
          employeeName={employeeName}
          onClose={() => setShowPreviousServiceForm(false)}
          onSubmit={handlePreviousServiceSubmit}
          hasExistingOriginal={records.some((record) => Number(record.is_original_appointment))}
        />
      )}
    </>
  );
}
