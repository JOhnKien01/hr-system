import { useState, useEffect, useCallback } from "react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";
import { getServiceRecordHistory } from "../api/employeeApi";

export default function ServiceRecord({ employeeId, refreshKey }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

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

  return (
    <>
      <Helmet>
        <title>
          Service Record | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="page-shell">

        <div className="service-record-header">

          <div className="service-record-header-text">

            <h1 className="page-title">
              Service Record
            </h1>

            <p className="page-description">
              Displays the complete employment history and appointment records of the employee.
            </p>

          </div>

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
            />
          )}

        </div>

      </div>
    </>
  );
}
