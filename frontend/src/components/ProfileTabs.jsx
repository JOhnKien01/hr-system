import {
  User,
  History,
  BookAlert,
} from "lucide-react";

export default function ProfileTabs({
  activeTab,
  setActiveTab,
}) {
  return (
    <div className="profile-tabs">

      <button
        className={`tab-btn ${
          activeTab === "personal"
            ? "active"
            : ""
        }`}
        onClick={() =>
          setActiveTab("personal")
        }
      >
        <User size={18} />
        Personal Information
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

         <button
        className={`tab-btn ${
          activeTab === "suspension"
            ? "active"
            : ""
        }`}
        onClick={() =>
          setActiveTab("suspension")
        }
      >
        <BookAlert size={18} />
        Suspension Records
      </button>

    </div>
  );
}