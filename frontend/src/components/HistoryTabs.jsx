import { LayoutGrid, Server, UsersRound, Briefcase, Building2 } from "lucide-react";

const TABS = [
  { key: "all", label: "All Activity", icon: LayoutGrid },
  { key: "system", label: "System", icon: Server },
  { key: "employee", label: "Employee", icon: UsersRound },
];

export default function HistoryTabs({
  activeTab,
  setActiveTab,
  activeSubTab,
  setActiveSubTab,
  counts = {},
}) {
  const employeeSubTabs = [
    { key: "official", label: "Official", icon: Building2 },
    { key: "contract", label: "Contract of Service", icon: Briefcase },
  ];

  return (
    <div className="history-tabs-wrapper">
      <div className="history-tabs" role="tablist">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`history-tab ${isActive ? "active" : ""}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {counts[tab.key] != null && (
                <span className="history-tab-count">{counts[tab.key]}</span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "employee" && (
        <div className="history-subtabs" role="tablist">
          {employeeSubTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.key;

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`history-subtab history-subtab-${tab.key} ${isActive ? "active" : ""}`}
                onClick={() => setActiveSubTab(tab.key)}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
                {counts[tab.key] != null && (
                  <span className="history-subtab-count">{counts[tab.key]}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
