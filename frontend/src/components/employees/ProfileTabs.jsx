import {
  User,
  History,
  BookAlert,
  Award,
  Scale,
  CalendarDays,
} from "lucide-react";

// The Employee Profile's own tabs. Pages that need a different set (e.g. the
// Contract of Service profile) pass `tabs` and get the identical markup and
// styling.
const EMPLOYEE_TABS = [
  { key: "personal", label: "Personal Information", icon: User },
  { key: "history", label: "Service Records", icon: History },
  { key: "leave", label: "Leave Records", icon: CalendarDays },
  { key: "suspension", label: "Suspension Records", icon: BookAlert },
  { key: "certificates", label: "Certificate History", icon: Award },
];

export default function ProfileTabs({
  activeTab,
  setActiveTab,
  // Historical (archived/trashed) profiles add the comparison tab.
  showComparison = false,
  // Optional custom tabs: [{ key, label, icon }]
  tabs,
}) {
  const tabItems =
    tabs ??
    (showComparison
      ? [
          ...EMPLOYEE_TABS,
          {
            key: "comparison",
            label: "Historical Record Comparison",
            icon: Scale,
          },
        ]
      : EMPLOYEE_TABS);

  return (
    <div className="profile-tabs">
      {tabItems.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          className={`tab-btn ${
            activeTab === key
              ? "active"
              : ""
          }`}
          onClick={() =>
            setActiveTab(key)
          }
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
    </div>
  );
}