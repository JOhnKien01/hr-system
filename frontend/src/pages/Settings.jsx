import "../styles/pages/dash.css";
import { useNavigate } from "react-router-dom";
import { useState } from "react";


export default function Settings() {
  return (
    <div className="page-shell">
      <h2 className="page-title">Settings</h2>
      <p className="page-description">
        Configure system preferences and account options from this page.
      </p>

      <div className="page-list">
        <div className="page-card">
          <h3 className="page-card-title">System Preferences</h3>
          <p className="page-card-paragraph">Notification alerts, access control, and display options.</p>
        </div>
        <div className="page-card">
          <h3 className="page-card-title">Account Settings</h3>
          <p className="page-card-paragraph">Manage profile information and security settings.</p>
        </div>
      </div>
    </div>
  );
}
