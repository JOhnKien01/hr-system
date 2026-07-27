import { useState } from "react";
import { Outlet } from "react-router-dom";

import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";

import "../styles/layout/MainLayout.css";

export default function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => !prev);
  };

  return (
    <div className="layout">

      <Sidebar isOpen={isSidebarOpen} />

      <div
        className={`layout-right ${
          isSidebarOpen ? "sidebar-open" : "sidebar-close"
        }`}
      >
        <Navbar toggleSidebar={toggleSidebar} />

        <main className="page-content">
          <Outlet />
        </main>
      </div>

    </div>
  );
}