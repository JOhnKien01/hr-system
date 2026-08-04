import { useState, useEffect } from "react";
import AddForm from "../components/Addform";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";
import { getAllEmployees, getDropdownOptions } from "../api/employeeApi";
import { Helmet } from "react-helmet-async";

import "../styles/pages/Employees.css";
import "../styles/pages/Dashboard.css";

export default function EmployeesPage() {

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [status, setStatus] = useState("");

  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Dropdown option lists for the toolbar filters (reuses the same endpoint AddForm uses)
  const [operatingUnitOptions, setOperatingUnitOptions] = useState([]);
  const [statusOptions, setStatusOptions] = useState([]);

  // Fetch the employee list from the backend
  const loadEmployees = () => {
    setLoading(true);
    setError(null);
    getAllEmployees()
      .then(setEmployees)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };


  useEffect(() => {
    loadEmployees();

    getDropdownOptions()
      .then((data) => {
        setOperatingUnitOptions(data.operatingUnits);
        setStatusOptions(data.employmentStatuses);
      })
      .catch((err) => console.error("Failed to load filter options:", err));
  }, []);

  // Columns matched exactly to what getAllEmployees() returns
  const columns = [
    { key: "plantilla_item_no", label: "Plantilla Item Number" },
    { key: "position_title", label: "Position Title" },
    { key: "full_name", label: "Full Name" },
    { key: "operating_unit_name", label: "Operating Unit" },
    { key: "sex", label: "Sex" },
    {
      key: "origin_appointment",
      label: "Date of Appointment",
      render: (row) =>
        row.origin_appointment
          ? new Date(row.origin_appointment).toLocaleDateString()
          : "—",
    },
    { key: "employment_status_name", label: "Status" },
  ];

  // Client-side filtering — search box + operating unit + status
  // (backend currently only supports ?lastName= search; the rest is filtered here)
  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      !search ||
      emp.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      emp.plantilla_item_no?.toLowerCase().includes(search.toLowerCase());

    const matchesOperatingUnit =
      !operatingUnit || emp.operating_unit_name === operatingUnit;

    const matchesStatus =
      !status || emp.employment_status_name === status;

    return matchesSearch && matchesOperatingUnit && matchesStatus;
  });

  const handleEmployeeAdded = () => {
    // Re-fetch the list so the newly added employee shows up immediately
    loadEmployees();
  };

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
            operatingUnitOptions={operatingUnitOptions}
            statusOptions={statusOptions}
            employeeCount={filteredEmployees.length}
            onAddEmployee={() => setIsOpen(true)}
          />

          {error ? (
            <p className="no-data" style={{ padding: 24 }}>
              Failed to load employees: {error}
            </p>
          ) : (
            <EmployeeTable columns={columns} data={filteredEmployees} loading={loading} />
          )}

          {isOpen && (
            <AddForm
              onClose={() => setIsOpen(false)}
              onEmployeeAdded={handleEmployeeAdded}
            />
          )}
        </div>
      </div>
    </>
  );
}