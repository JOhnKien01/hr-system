import {
  User,
  History,
} from "lucide-react";

export default function ProfileTabs({
  activeTab,
  setActiveTab,
}) {
  return (
    <div className="profile-tabs">

      <button
        className={`tab-btn ${
          activeTab === "overview"
            ? "active"
            : ""
        }`}
        onClick={() =>
          setActiveTab("overview")
        }
      >
        <User size={18} />
        Overview
      </button>

      <button
        className={`tab-btn ${
          activeTab === "history"
            ? "active"
            : ""
        }`}
        onClick={() =>
          setActiveTab("history")
        }
      >
        <History size={18} />
        Service Records
      </button>

    </div>
  );
}