<<<<<<< HEAD
import "../styles/pages/employee-pages.css";

export default function Employees() {
  return (
    <div className="page-shell">
      <h2 className="page-title">Employees</h2>
      <p className="page-description">
        This page is now active so employee records can be reviewed and managed.
      </p>

      <div className="page-grid">
        <div className="page-card">
          <h3 className="page-card-title">Active Employees</h3>
          <p className="page-card-value">128</p>
        </div>
        <div className="page-card">
          <h3 className="page-card-title">New Hires</h3>
          <p className="page-card-value green">14</p>
        </div>
        <div className="page-card">
          <h3 className="page-card-title">Pending Requests</h3>
          <p className="page-card-value red">6</p>
        </div>
      </div>
    </div>
  );
}
=======
import { useState } from "react";
import AddForm from "../components/Addform";

export default function EmployeesPage() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <h1>Employees</h1>
      <button onClick={() => setIsOpen(true)}>Add</button>

      {/* employee list here */}

      {isOpen && <AddForm onClose={() => setIsOpen(false)} />}
    </div>
  );
}
>>>>>>> 760bb81cb11613483013349a169ab6701e695019
