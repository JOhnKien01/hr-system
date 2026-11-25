import { Check, Palette, RefreshCw, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { useAutoRefreshPreferences } from "../hooks/useAutoRefreshPreferences";
import { useRefresh } from "../contexts/RefreshContext";
import SelectDropdown from "./SelectDropdown";
import { REFRESH_INTERVAL_OPTIONS } from "../utils/refreshPreferences.js";
import "../styles/components/DisplaySettings.css";

// Preview palette per theme. Each value mirrors the matching token in
// global.css for that theme, so the swatch shows the real page background,
// card surface, sidebar and accent rather than an approximation:
//   page    = --bg-primary      surface = --bg-secondary
//   sidebar = --sidebar-bg      tint    = --primary-light (accent surface)
//   accent  = --primary-color   border  = --border-color
// Only the two shipped themes are listed; the removed Dark, Midnight, Forest
// and Royal entries lived here and in global.css.
const themeOptions = [
  {
    id: "light",
    label: "Light",
    description: "Clean white and light-gray surfaces.",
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
    description: "DOTr-inspired light blue surfaces.",
    icon: Palette,
    page: "#dfe9f9",
    surface: "#f6faff",
    sidebar: "#c9dbf5",
    tint: "#cfe0fb",
    accent: "#1d4ed8",
    border: "#aec8ec",
  },
];

const formatSyncTime = (value) => {
  if (!value) return "Not yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not yet";
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
};

export default function DisplaySettings() {
  const { theme, setTheme } = useTheme();
  const {
    autoRefreshEnabled,
    refreshIntervalMs,
    setAutoRefreshEnabled,
    setRefreshIntervalMs,
    lastSyncedAt,
  } = useAutoRefreshPreferences();
  const { nextRefreshAt } = useRefresh();
  const intervalLabel =
    REFRESH_INTERVAL_OPTIONS.find((option) => option.value === refreshIntervalMs)
      ?.label ?? "60 seconds";

  return (
    <div className="display-settings-page">

      <div className="display-header">
        <h1>Appearance &amp; Preferences</h1>
        <p>Customize the look and feel of the system.</p>
      </div>


      {/* ==========================================
          THEME
      ========================================== */}

      <div className="display-card">

        <div className="display-card-header">
          <div className="display-card-icon">
            <Palette size={20} />
          </div>
          <div>
            <h2>Theme</h2>
            <p>Choose your preferred color theme.</p>
          </div>
        </div>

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
                className={
                  "theme-card" + (isActive ? " theme-card-active" : "")
                }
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
                  <div
                    className="theme-card-mini-header"
                    style={{ background: t.surface }}
                  />
                  <div className="theme-card-mini-row">
                    <div className="theme-card-mini-sidebar" style={{ background: t.sidebar }} />
                    <div className="theme-card-mini-content" style={{ background: t.tint }} />
                  </div>
                </div>

                <div className="theme-card-info">
                  <Icon
                    size={16}
                    style={{ color: isActive ? t.accent : undefined }}
                  />
                  <span>{t.label}</span>
                </div>

                <span className="theme-card-description">
                  {t.description}
                </span>

              </button>
            );

          })}

        </div>

      </div>

      {/* ==========================================
          AUTOMATIC DATA REFRESH
      ========================================== */}

      <div className="display-card">
        <div className="display-card-header">
          <div className="display-card-icon">
            <RefreshCw size={20} />
          </div>
          <div>
            <h2>Automatic Data Refresh</h2>
            <p>Keep dashboard and employee data in sync with the server.</p>
          </div>
        </div>

        <div className="auto-refresh-settings">
          <div className="auto-refresh-row">
            <div>
              <span className="auto-refresh-label">Enable automatic refresh</span>
              <span className="auto-refresh-hint">
                Manual refresh from the navbar stays available either way.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoRefreshEnabled}
              aria-label="Enable automatic refresh"
              className={
                "auto-refresh-toggle" +
                (autoRefreshEnabled ? " auto-refresh-toggle--on" : "")
              }
              onClick={() => setAutoRefreshEnabled(!autoRefreshEnabled)}
            >
              <span className="auto-refresh-toggle-knob" aria-hidden="true" />
            </button>
          </div>

          <SelectDropdown
            label="Refresh interval"
            value={refreshIntervalMs}
            options={REFRESH_INTERVAL_OPTIONS}
            onChange={setRefreshIntervalMs}
            id="auto-refresh-interval"
            fixedPanel
          />

          <div className="display-refresh-info">
            <p>Automatic refresh: <strong>{autoRefreshEnabled ? "Enabled" : "Disabled"}</strong></p>
            <p>Refresh interval: <strong>{intervalLabel}</strong></p>
            <p>Last successful sync: <strong>{formatSyncTime(lastSyncedAt)}</strong></p>
            <p>
              Next scheduled refresh:{" "}
              <strong>
                {autoRefreshEnabled ? formatSyncTime(nextRefreshAt) : "Not scheduled"}
              </strong>
            </p>
          </div>
        </div>

      </div>

    </div>
  );
}
