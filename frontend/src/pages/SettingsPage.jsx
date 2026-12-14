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
  Wand2,
  ServerCog,
} from "lucide-react";

import "../styles/pages/Settings.css";
import { useAccount } from "../context/account";

// Categories are grouped by the part of the system they change. The order is
// the reading order of the page: personal first, server-side last.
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
      { key: "auto-fill", label: "Auto Fill", Icon: Wand2, available: true },
    ],
  },
  {
    label: "System",
    items: [
      { key: "configuration", label: "Configuration", Icon: ServerCog, available: true },
    ],
  },
];

// Categories whose API answers 403 for everyone else.
const ADMIN_ONLY_KEYS = new Set(["backup-recovery", "configuration"]);

export default function SettingsPage() {
  // The settings children are static routes, so route params never expose a
  // category here. Match the location instead: refresh, direct links and
  // browser back/forward all derive the same single active item.
  const match = useMatch("/settings/:category");
  const active = match?.params.category ?? "display";
  const { account } = useAccount();
  // Backup & Restore and Configuration are admin-only on the API; don't offer
  // non-admins a page that can only answer 403.
  const isAdmin = account?.role === "admin";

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
              <p className="settings-page-subtitle">
                Personal preferences, account security and the HR rules that every module reads.
              </p>
            </div>
          </div>
        </div>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings categories">
            {CATEGORY_GROUPS.map((group) => (
              <div key={group.label} className="settings-nav-group">
                <div className="settings-nav-group-label">{group.label}</div>
                {group.items
                  .filter((item) => isAdmin || !ADMIN_ONLY_KEYS.has(item.key))
                  .map(({ key, label, Icon, available }) => {
                    const isActive = active === key;
                    return (
                      <Link
                        key={key}
                        to={`/settings/${key}`}
                        className={`settings-nav-item${isActive ? " settings-nav-item-active" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <span className="settings-nav-icon" aria-hidden="true">
                          <Icon size={17} />
                        </span>
                        <span className="settings-nav-label">{label}</span>
                        {!available && <span className="settings-nav-badge">Coming Soon</span>}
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
