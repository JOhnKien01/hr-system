import "../styles/components/Sidebar.css";
import { NavLink } from "react-router-dom";

import {
  LayoutDashboard,
  Users,
  History,
  FileUser,
  Archive,
  Trash2,
} from "lucide-react";

export default function Sidebar({ isOpen }) {
  return (
    <aside
      className={`sidebar ${
        isOpen ? "open" : ""
      }`}
    >

      {/* =================================================
          NAVIGATION
      ================================================= */}

      <nav className="sidebar-menu">

        {/* OVERVIEW */}
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >
          <LayoutDashboard size={20} />

          <span>
            Overview
          </span>
        </NavLink>


        {/* EMPLOYEES */}
        <NavLink
          to="/employees"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >
          <Users size={20} />

          <span>
            Employees
          </span>
        </NavLink>


        {/* CONTRACT OF SERVICE / JOB ORDER */}
        <NavLink
          to="/contract-of-service"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item contract-service-item active"
              : "sidebar-item contract-service-item"
          }
        >

          <FileUser size={20} />

          <span className="contract-service-text">
            <span>Contract of Service /</span>
            <span>Job Order</span>
          </span>

        </NavLink>


        {/* ARCHIVE */}
        <NavLink
          to="/archive"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >
          <Archive size={20} />

          <span>
            Archive
          </span>
        </NavLink>


        {/* TRASH BIN */}
        <NavLink
          to="/trash-bin"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >
          <Trash2 size={20} />

          <span>
            Trash Bin
          </span>
        </NavLink>


        {/* HISTORY */}
        <NavLink
          to="/history"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >
          <History size={20} />

          <span>
            History
          </span>
        </NavLink>

      </nav>


      {/* =================================================
          FOOTER
      ================================================= */}

      <div className="sidebar-footer">

      </div>

    </aside>
  );
}