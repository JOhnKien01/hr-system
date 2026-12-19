import { Bell, Check, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";
import { SettingsPageHeader, SettingsSection } from "../settings/SettingsBlocks";
import "../../styles/components/DisplaySettings.css";

// Preview palette per theme. Each value mirrors the matching token in global.css for that theme, so the swatch shows the real page background, card surface, sidebar and accent rather than an approximation:
//   page    = --bg-primary      surface = --bg-secondary
//   sidebar = --sidebar-bg      tint    = --primary-light (accent surface)
//   accent  = --primary-color   border  = --border-color
// Only the three shipped themes are listed; the removed Midnight, Forest
// and Royal entries lived here and in global.css.
const themeOptions = [
  {
    id: "light",
    label: "Light",
    description: "Neutral grey page, white cards, blue accent.",
    icon: Sun,
    page: "#f4f6f9",
    surface: "#ffffff",
    sidebar: "#eef2f7",
    tint: "#e8f1fe",
    accent: "#2563eb",
    border: "#e2e8f0",
  },
  {
    id: "blue",
    label: "Blue",
    description: "Blue page and sidebar, softer white cards.",
    icon: Palette,
    page: "#dfe9f9",
    surface: "#f6faff",
    sidebar: "#c9dbf5",
    tint: "#cfe0fb",
    accent: "#1d4ed8",
    border: "#aec8ec",
  },
  {
    id: "dark",
    label: "Dark",
    description: "Deep navy page, dark cards, light text and a soft blue accent.",
    icon: Moon,
    page: "#0b1220",
    surface: "#172033",
    sidebar: "#111a2b",
    tint: "#1e3a5f",
    accent: "#60a5fa",
    border: "#2b3a52",
  },
];

export default function DisplaySettings() {
  const { theme, setTheme, emailNotifications, setEmailNotifications } = useTheme();
  const activeTheme = themeOptions.find((option) => option.id === theme);

  return (
    <div className="settings-content-card">
      <SettingsPageHeader
        icon={<Palette size={18} />}
        title="Settings / Appearance & Preferences"
      />

      <SettingsSection
        icon={<Palette size={16} />}
        title="Theme"
        description="Each theme changes the page background, cards, sidebar and accent colour."
        actions={
          activeTheme && (
            <span className="settings-pill settings-pill--info">{activeTheme.label} theme in use</span>
          )
        }
      >
        <div className="theme-grid" role="radiogroup" aria-label="Theme">
          {themeOptions.map((t) => {
            const Icon = t.icon;
            const isActive = theme === t.id;

            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                className={"theme-card" + (isActive ? " theme-card-active" : "")}
                onClick={() => setTheme(t.id)}
              >
                {/* Selected indicator — the check only appears on the
                    active card; the ring keeps both cards the same size. */}
                <span className="theme-card-check" aria-hidden="true">
                  {isActive && <Check size={14} strokeWidth={3} />}
                </span>

                {/* Page background, then the card/header surface, the sidebar
                    and an accent-tinted panel — the four surfaces the theme
                    actually paints. */}
                <div
                  className="theme-card-preview"
                  style={{
                    background: t.page,
                    borderColor: isActive ? t.accent : t.border,
                  }}
                >
                  <div className="theme-card-mini-header" style={{ background: t.surface }} />
                  <div className="theme-card-mini-row">
                    <div className="theme-card-mini-sidebar" style={{ background: t.sidebar }} />
                    <div className="theme-card-mini-content" style={{ background: t.tint }} />
                  </div>
                </div>

                <div className="theme-card-info">
                  <Icon size={16} style={{ color: isActive ? t.accent : undefined }} />
                  <span>{t.label}</span>
                </div>
                <p className="theme-card-desc">{t.description}</p>
              </button>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<Bell size={16} />}
        title="Email Notifications"
        description="Receive the automatic HR reminder digests (birthdays, contract endings, suspensions, retirements) by email."
      >
        <div className="settings-row-list">
          <div className="settings-control-row">
            <div className="settings-control-body">
              <span className="settings-control-title">Email digests</span>
              <p className="settings-control-hint">
                {emailNotifications
                  ? "You will receive the HR reminder digests at your account email."
                  : "You will not receive the HR reminder digests by email. In-app notifications are unaffected."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={emailNotifications}
              aria-label="Toggle email notifications"
              className={`settings-switch ${emailNotifications ? "is-on" : ""}`}
              onClick={() => setEmailNotifications(!emailNotifications)}
            >
              <span className="settings-switch-track" aria-hidden="true">
                <span className="settings-switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
