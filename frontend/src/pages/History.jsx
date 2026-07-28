import "../styles/pages/dash.css";
import { useNavigate } from "react-router-dom";
import { useState } from "react";


export default function History() {
  return (
    <div className="page-shell">
      <h2 className="page-title">History</h2>
      <p className="page-description">
        This screen shows recent activity and records for the HR system.
      </p>

      <div className="page-list">
        <div className="page-card">
          <strong className="page-card-time">09:30 AM</strong>
          <div className="page-card-text">Employee profile updated by Admin.</div>
        </div>
        <div className="page-card">
          <strong className="page-card-time">11:15 AM</strong>
          <div className="page-card-text">Leave request approved for Jane Santos.</div>
        </div>
        <div className="page-card">
          <strong className="page-card-time">02:40 PM</strong>
          <div className="page-card-text">New employee added to the system.</div>
        </div>
      </div>
    </div>
  );
}
