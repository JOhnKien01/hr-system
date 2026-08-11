import { Server, UsersRound } from "lucide-react";

const TABS = [
  { key: "system", label: "System activity", icon: Server },
  { key: "employee", label: "Employee changes", icon: UsersRound },
];

export default function HistoryTabs({ activeTab, setActiveTab, counts = {} }) {
  return (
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
            <Icon size={16} />
            <span>{tab.label}</span>
            {counts[tab.key] != null && (
              <span className="history-tab-count">{counts[tab.key]}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}