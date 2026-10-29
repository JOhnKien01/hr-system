import {
  User,
  History,
  BookAlert,
  Award,
  Scale,
} from "lucide-react";

export default function ProfileTabs({
  activeTab,
  setActiveTab,
  // Historical (archived/trashed) profiles add the comparison tab.
  showComparison = false,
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

      <button
        className={`tab-btn ${
          activeTab === "certificates"
            ? "active"
            : ""
        }`}
        onClick={() =>
          setActiveTab("certificates")
        }
      >
        <Award size={18} />
        Certificate History
      </button>

      {showComparison && (
        <button
          className={`tab-btn ${
            activeTab === "comparison"
              ? "active"
              : ""
          }`}
          onClick={() =>
            setActiveTab("comparison")
          }
        >
          <Scale size={18} />
          Historical Record Comparison
        </button>
      )}

    </div>
  );
}