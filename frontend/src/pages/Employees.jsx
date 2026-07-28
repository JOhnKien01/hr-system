import { useNavigate } from "react-router-dom";
import { useState } from "react";
import AddForm from "../components/Addform";
import "../styles/pages/Employees.css";

import "../styles/pages/dash.css";
export default function EmployeesPage() {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [status, setStatus] = useState("");

  const employeeCount = 128; // replace with real data later

  return (
    <div className="page-shell">
      <h2 className="page-title">Employees</h2>
      <p className="page-description">
        This screen shows a list of all employees in the system.
      </p>
    <div className="employees-page">
      <div className="employees-toolbar">
        <h1 className="employees-title">
          Employees <span className="employees-count">({employeeCount})</span>
        </h1>

        <input
          type="text"
          className="employees-search"
          placeholder="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          className="employees-filter"
          value={operatingUnit}
          onChange={(e) => setOperatingUnit(e.target.value)}
        >
          <option value="">Operating Unit</option>
        </select>

        <select
          className="employees-filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Status</option>
        </select>

        <button className="add-employee-btn" onClick={() => setIsOpen(true)}>
          + Add Employee
        </button>
      </div>

      <div className="employees-table-wrapper">
        <table className="employees-table">
          <thead>
            <tr>
              <th>Pantilla Item Number</th>
              <th>Position Title</th>
              <th>Fullname</th>
              <th>Operating Unit</th>
              <th>Sex</th>
              <th>Date Appointment</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {/* employee rows go here */}
          </tbody>
        </table>
      </div>

      {isOpen && <AddForm onClose={() => setIsOpen(false)} />}
    </div>
    </div>
  );
}