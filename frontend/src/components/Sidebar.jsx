import "../styles/components/Sidebar.css";
import { NavLink, useNavigate } from "react-router-dom";

import {
  LayoutDashboard,
  Users,
  History,
  UsersRound,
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


        <NavLink
          to="/contract-of-service"
          className={({ isActive }) =>
            isActive
              ? "sidebar-item active"
              : "sidebar-item"
          }
        >

          <UsersRound size={20} />

          <span>
            Contract of Service
          </span>

        </NavLink>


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
          LOGOUT
      ================================================= */}

      <div className="sidebar-footer">



      </div>

    </aside>

  );

}