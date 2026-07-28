import {useNavigate} from "react-router-dom";
import { useState } from "react";

import "../styles/pages/dash.css";


export default function Employees() {
  return (
    <div className="page-shell">
      <h2 className="page-title">Employees</h2>
      <p className="page-description">
        This screen shows a list of all employees in the system.
      </p>
    </div>
  );
}
