import { Helmet } from "react-helmet-async";
import { Link, Outlet, useParams } from "react-router-dom";
import {
  Database,
  Palette,
  ShieldCheck,
  Lock,
  SlidersHorizontal,
  CalendarClock,
  CalendarDays,
  Info,
} from "lucide-react";

import "../styles/pages/Settings.css";

const CATEGORIES = [
  { key: "backup-recovery", label: "Backup & Restore", Icon: Database, available: true },
  { key: "display", label: "Appearance & Preferences", Icon: Palette, available: true },
  { key: "security", label: "Security", Icon: ShieldCheck, available: true },
  { key: "privacy", label: "Privacy", Icon: Lock, available: false },
  { key: "system", label: "System Settings", Icon: SlidersHorizontal, available: false },
  { key: "retirement", label: "Retirement Auto-Archiving", Icon: CalendarClock, available: true },
  { key: "leave-entitlements", label: "Leave Entitlements", Icon: CalendarDays, available: true },
  { key: "about", label: "About", Icon: Info, available: true },
];

export default function SettingsPage() {
  const { category } = useParams();
  const active = category || "backup-recovery";

  return (
    <>
      <Helmet>
        <title>Settings | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="page-shell settings-page">
        <div className="settings-page-header">
          <div className="settings-page-title-row">
            <span className="settings-page-title-icon" aria-hidden="true">
              <SlidersHorizontal size={22} />
            </span>
            <div>
              <h1 className="page-title">Settings</h1>
              <p className="page-description">
                Manage system configuration, data maintenance, and application preferences.
              </p>
            </div>
          </div>
        </div>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings categories">
            {CATEGORIES.map(({ key, label, Icon, available }) => {
              const isActive = active === key;
              return (
                <Link
                  key={key}
                  to={`/settings/${key}`}
                  className={`settings-nav-item${isActive ? " settings-nav-item-active" : ""}`}
                >
                  <span className="settings-nav-icon">
                    <Icon size={17} />
                  </span>
                  <span className="settings-nav-label">{label}</span>
                  {!available && (
                    <span className="settings-nav-badge">Coming Soon</span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="settings-content">
            <Outlet />
          </div>
        </div>
      </div>
    </>
  );
}
