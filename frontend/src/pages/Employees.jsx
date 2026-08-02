import { useState } from "react";
import AddForm from "../components/Addform";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";
import { employees } from "../data/employees";
import { Helmet } from "react-helmet-async";

import "../styles/pages/Employees.css";
import "../styles/pages/Dashboard.css";

export default function EmployeesPage() {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [status, setStatus] = useState("");
  const [loading] = useState(false);

  const columns = [
    { key: "itemNumber", label: "Plantilla Item Number" },
    { key: "position", label: "Position Title" },
    { key: "fullname", label: "Fullname" },
    { key: "operatingUnit", label: "Place of Assignment" },
    { key: "sex", label: "Sex" },
    { key: "dateAppointment", label: "Date of Appointment" },
    { key: "status", label: "Status" },
  ];

  const employeeCount = employees.length;

  return (
    <>
      <Helmet>
      <title>Employees | DOTr Human Resource Information System</title>
        </Helmet>
    <div className="page-shell">
      <h2 className="page-title">Employees</h2>
      <p className="page-description">
        This screen shows a list of all employees in the system.
      </p>
    <div className="employees-page">
      <EmployeeToolbar
        search={search}
        setSearch={setSearch}
        operatingUnit={operatingUnit}
        setOperatingUnit={setOperatingUnit}
        status={status}
        setStatus={setStatus}
        employeeCount={employeeCount}
        onAddEmployee={() => setIsOpen(true)}
      />

      <EmployeeTable columns={columns} data={employees} loading={loading} />

      {isOpen && <AddForm onClose={() => setIsOpen(false)} />}
    </div>
    </div>
    </>
  );
}