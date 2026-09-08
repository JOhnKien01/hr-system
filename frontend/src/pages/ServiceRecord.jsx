import { useState, useEffect, useCallback } from "react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";
import PreviousServiceForm from "../components/PreviousServiceForm";
import { addPreviousServiceRecord, getServiceRecordHistory } from "../api/employeeApi";
import { Plus } from "lucide-react";

export default function ServiceRecord({ employeeId, refreshKey }) {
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

  const handlePreviousServiceSubmit = async (recordData) => {
    await addPreviousServiceRecord(employeeId, recordData);
    await loadRecords(employeeId);
  };

  const handleRecordDeleted = (serviceRecordId) => {
    setRecords((previous) => previous.filter(
      (record) => record.service_record_id !== serviceRecordId,
    ));
  };

  return (
    <>
      <Helmet>
        <title>
          Service Record | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="page-shell service-record-page-shell">

        <div className="service-record-header">

          <div className="service-record-header-text">

            <h1 className="page-title">
              Service Record
            </h1>


          </div>

          <button
            type="button"
            className="service-record-add-button"
            onClick={() => setShowPreviousServiceForm(true)}
          >
            <Plus size={17} />
            Add Service Record
          </button>

        </div>

        <div className="service-record-card">

          {loading ? (
            <p style={{ padding: 24 }}>Loading service records…</p>
          ) : error ? (
            <p style={{ padding: 24, color: "red" }}>Failed to load service records: {error}</p>
          ) : (
            <ServiceRecordTable
              records={records}
              employeeId={employeeId}
              onUpdated={() => loadRecords(employeeId)}
              onDeleted={handleRecordDeleted}
            />
          )}

        </div>

      </div>

      {showPreviousServiceForm && (
        <PreviousServiceForm
          onClose={() => setShowPreviousServiceForm(false)}
          onSubmit={handlePreviousServiceSubmit}
        />
      )}
    </>
  );
}
