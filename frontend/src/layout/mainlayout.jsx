import { useState } from "react";
import { Outlet } from "react-router-dom";

import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import SecurityPasscodeGate from "../components/auth/SecurityPasscodeGate";
import UpdateBanner from "../components/UpdateBanner";
import { AccountProvider } from "../context/AccountContext";
import { TagProvider } from "../context/TagContext";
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
        {/* Shared personnel tags: one list for every signed-in page; mounted
            inside AccountProvider because it reads the account permissions. */}
        <TagProvider>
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
                {/* Signed-in only: hidden on the login page and behind the
                    passcode lock screen (the gate hides its children). */}
                <UpdateBanner />
              </div>
            </SecurityPasscodeGate>
          </SecurityPasscodeProvider>
        </RealtimeProvider>
        </TagProvider>
      </AccountProvider>
  );
}