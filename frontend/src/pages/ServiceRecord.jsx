import { useState } from "react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";

const sampleRecords = [
  {
    id: 1,
    from: "Jan 15, 2018",
    to: "Jan 14, 2019",
    designation: "Administrative Aide VI",
    status: "Permanent",
    salary: "SG-6",
    station: "Office of the Undersecretary for Administration",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 2,
    from: "Jan 15, 2019",
    to: "Jan 14, 2020",
    designation: "Administrative Aide VI",
    status: "Permanent",
    salary: "SG-6",
    station: "Office of the Undersecretary for Administration",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 3,
    from: "Jan 15, 2020",
    to: "Jan 14, 2021",
    designation: "Administrative Assistant III",
    status: "Permanent",
    salary: "SG-8",
    station: "Office of the Secretary",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 4,
    from: "Jan 15, 2021",
    to: "Jan 14, 2022",
    designation: "Administrative Assistant III",
    status: "Permanent",
    salary: "SG-8",
    station: "Office of the Secretary",
    leaveWithoutPay: "Jun 1 - Jun 15, 2021",
    separation: "",
  },
  {
    id: 5,
    from: "Jan 15, 2022",
    to: "Jan 14, 2023",
    designation: "Administrative Officer II",
    status: "Permanent",
    salary: "SG-10",
    station: "Department of Transportation",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 6,
    from: "Jan 15, 2023",
    to: "Jan 14, 2024",
    designation: "Administrative Officer II",
    status: "Permanent",
    salary: "SG-10",
    station: "Department of Transportation",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 7,
    from: "Jan 15, 2024",
    to: "Jan 14, 2025",
    designation: "Administrative Officer III",
    status: "Permanent",
    salary: "SG-13",
    station: "Department of Transportation",
    leaveWithoutPay: "",
    separation: "",
  },
  {
    id: 8,
    from: "Jan 15, 2025",
    to: "Present",
    designation: "Administrative Officer III",
    status: "Permanent",
    salary: "SG-13",
    station: "Department of Transportation",
    leaveWithoutPay: "",
    separation: "",
  },
];

export default function ServiceRecord() {
  const [records] = useState(sampleRecords);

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

          <ServiceRecordTable
            records={records}
          />

        </div>

      </div>
    </>
  );
}
