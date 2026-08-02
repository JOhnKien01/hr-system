import "../styles/pages/ServiceRecord.css";
import ServiceRecordTable from "../components/ServiceRecordTable";

export default function ServiceRecord() {
  const records = [];

  return (
    <div className="page-shell">
      <h1 className="page-title">Service Record</h1>

      <p className="page-description">
        Displays the complete employment history and appointment records of the employee.
      </p>

      <div className="service-record-card">
        <ServiceRecordTable records={records} />
      </div>
    </div>
  );
}


// you only need to update:
//<ServiceRecordTable records={data} />
// to
//const { data } = await axios.get("/service-records");