import { Helmet } from "react-helmet-async";
import ProfileSetting from "./ProfileSetting";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { User, Monitor, DatabaseBackup, Shield } from "lucide-react";
import "../styles/pages/Settings.css";

const settingsCards = [
  {
    id: "account",
    title: "Account Settings",
    description: "Manage your personal information, email, and password.",
    icon: User,
    path: "/settings/profile-settings",
  },
  {
    id: "display",
    title: "Display",
    description: "Customize the look and feel of the system interface.",
    icon: Monitor,
    path: "/settings/display",
  },
  {
    id: "security",
    title: "Security",
    description: "Review login activity and manage security preferences.",
    icon: Shield,
    path: "/settings/security",
  },
  {
    id: "backup",
    title: "Backup & Recovery",
    description: "Create backups and restore system data.",
    icon: DatabaseBackup,
    path: "/settings/backup-recovery",
  },
];

export default function Settings() {
  const navigate = useNavigate();

  return (
    <>
      <Helmet>
        <title>Settings | DOTr Human Resource Information System</title>
      </Helmet>

      <ProfileSetting />
      <div className="page-shell">

        <div className="settings-landing-header">
          <h2 className="page-title">Settings</h2>
          <p className="page-description">
            Configure system settings and manage your account.
          </p>
        </div>

        <div className="settings-card-grid">

          {settingsCards.map((card) => {

            const Icon = card.icon;

            return (
              <button
                key={card.id}
                type="button"
                className="settings-card"
                onClick={() => navigate(card.path)}
              >

                <div className="settings-card-icon">
                  <Icon size={22} />
                </div>

                <div className="settings-card-body">
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                </div>

              </button>
            );

          })}

        </div>

      </div>
    </>
  );
}
