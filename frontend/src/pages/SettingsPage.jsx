import { Helmet } from "react-helmet-async";
import { Link, Outlet, useMatch } from "react-router-dom";
import {
  Database,
  Palette,
  ShieldCheck,
  Lock,
  SlidersHorizontal,
  CalendarClock,
  CalendarDays,
  Info,
  Cog,
  Globe,
  AppWindow,
  Wrench,
} from "lucide-react";

import "../styles/pages/Settings.css";

const CATEGORY_GROUPS = [
  {
    label: "General",
    items: [
      { key: "display", label: "Appearance & Preferences", Icon: Palette, available: true },
      { key: "about", label: "About", Icon: Info, available: true },
    ],
  },
  {
    label: "Account & Security",
    items: [
      { key: "security", label: "Security", Icon: ShieldCheck, available: true },
      { key: "privacy", label: "Privacy", Icon: Lock, available: false },
    ],
  },
  {
    label: "Data Management",
    items: [
      { key: "backup-recovery", label: "Backup & Restore", Icon: Database, available: true },
    ],
  },
  {
    label: "HR Configuration",
    items: [
      { key: "leave-entitlements", label: "Leave Entitlements", Icon: CalendarDays, available: true },
      { key: "retirement", label: "Retirement & Archiving", Icon: CalendarClock, available: true },
    ],
  },
  {
    label: "System Configuration",
    items: [
      { key: "general-system", label: "General System Settings", Icon: Cog, available: false },
      { key: "regional-date", label: "Regional & Date Settings", Icon: Globe, available: false },
      { key: "application-config", label: "Application Configuration", Icon: AppWindow, available: false },
      { key: "maintenance", label: "Maintenance Options", Icon: Wrench, available: false },
    ],
  },
];

export default function SettingsPage() {
  // The settings children are static routes, so route params never expose a
  // category here. Match the location instead: refresh, direct links and
  // browser back/forward all derive the same single active item.
  const match = useMatch("/settings/:category");
  const active = match?.params.category ?? "display";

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
            </div>
          </div>
        </div>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings categories">
            {CATEGORY_GROUPS.map((group) => (
              <div key={group.label} className="settings-nav-group">
                <div className="settings-nav-group-label">{group.label}</div>
                {group.items.map(({ key, label, Icon, available }) => {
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
              </div>
            ))}
          </nav>

          <div className="settings-content">
            <Outlet />
          </div>
        </div>
      </div>
    </>
  );
}
