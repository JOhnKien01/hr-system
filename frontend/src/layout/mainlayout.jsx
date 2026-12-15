import { useState } from "react";
import { Outlet } from "react-router-dom";

import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import SecurityPasscodeGate from "../components/auth/SecurityPasscodeGate";
import RestorePromptDialog from "../components/ui/RestorePromptDialog";
import { AccountProvider } from "../context/AccountContext";
import { SecurityPasscodeProvider } from "../context/SecurityPasscodeContext";
import { RealtimeProvider } from "../context/RealtimeProvider";

import "../styles/layout/mainlayout.css";

export default function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => !prev);
  };

  return (
    <AccountProvider>
        {/* One app-wide socket; it starts only for a signed-in account and is
            torn down on logout when MainLayout unmounts. */}
        <RealtimeProvider>
          <SecurityPasscodeProvider>
            <SecurityPasscodeGate>
              <div
                className={`layout ${
                  isSidebarOpen ? "sidebar-open" : "sidebar-close"
                }`}
              >
                {/* Navbar */}
                <header className="layout-navbar">
                  <Navbar />
                </header>

                {/* Sidebar */}
                <aside className="layout-sidebar">
                  <Sidebar isOpen={isSidebarOpen} onToggle={toggleSidebar} />
                </aside>

                {/* Main Content */}
                <main className="layout-content">
                  <Outlet />
                </main>
              </div>
              {/* One-time choice on a new installation: restore a backup or
                  start fresh. Renders above everything, admin-only. */}
              <RestorePromptDialog />
            </SecurityPasscodeGate>
          </SecurityPasscodeProvider>
        </RealtimeProvider>
      </AccountProvider>
  );
}