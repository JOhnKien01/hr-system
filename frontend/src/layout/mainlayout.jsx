import { useState } from "react";
import { Outlet } from "react-router-dom";

import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";

import "../styles/layout/mainlayout.css";

export default function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => !prev);
  };

  return (
    <div
      className={`layout ${
        isSidebarOpen ? "sidebar-open" : "sidebar-close"
      }`}
    >
      {/* Navbar */}
      <header className="layout-navbar">
        <Navbar toggleSidebar={toggleSidebar} />
      </header>

      {/* Sidebar */}
      <aside className="layout-sidebar">
        <Sidebar isOpen={isSidebarOpen} />
      </aside>

      {/* Main Content */}
      <main className="layout-content">
        <Outlet />
      </main>
    </div>
  );
}