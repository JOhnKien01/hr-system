import { NavLink, Outlet } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import "../styles/pages/Settings.css";

export default function Settings() {
  return (
    <>
          <Helmet>
          <title>Settings | DOTr Human Resource Information System</title>
            </Helmet>

    <div className="page-shell">
      <h2 className="page-title">Settings</h2>

      <p className="page-description">
        Configure system settings and manage system maintenance.
      </p>

      <div className="settings-tabs">

        <NavLink
          to="profile-settings"
          className={({ isActive }) =>
            isActive ? "tab active" : "tab"
          }
        >
          Profile Settings
        </NavLink>

        <NavLink
          to="backup-recovery"
          className={({ isActive }) =>
            isActive ? "tab active" : "tab"
          }
        >
          Backup & Recovery
        </NavLink>

      </div>

      <div className="settings-content">
        <Outlet />
      </div>

    </div>
    </>
  );
}