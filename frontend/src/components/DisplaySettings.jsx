import { Sun, Moon, Palette } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import "../styles/components/DisplaySettings.css";

// Preview palette per theme. Each value mirrors the matching token in
// global.css for that theme, so the swatch shows the real page background,
// card surface, sidebar and accent rather than an approximation:
//   page    = --bg-primary      surface = --bg-secondary
//   sidebar = --sidebar-bg      tint    = --primary-light (accent surface)
//   accent  = --primary-color   border  = --border-color
const themeOptions = [
  {
    id: "light",
    label: "Light",
    icon: Sun,
    page: "#f4f6f9",
    surface: "#ffffff",
    sidebar: "#eef2f7",
    tint: "#e8f1fe",
    accent: "#2563eb",
    border: "#e2e8f0",
  },
  {
    id: "dark",
    label: "Dark",
    icon: Moon,
    page: "#202225",
    surface: "#2a2d31",
    sidebar: "#1b1d20",
    tint: "#2b3b55",
    accent: "#9ec5ff",
    border: "#3d4147",
  },
  {
    id: "blue",
    label: "Blue",
    icon: Sun,
    page: "#dfe9f9",
    surface: "#f6faff",
    sidebar: "#c9dbf5",
    tint: "#cfe0fb",
    accent: "#1d4ed8",
    border: "#aec8ec",
  },
  {
    id: "midnight",
    label: "Midnight",
    icon: Moon,
    page: "#050a14",
    surface: "#0c1424",
    sidebar: "#060b18",
    tint: "#1e1b4b",
    accent: "#818cf8",
    border: "#22304e",
  },
  {
    id: "forest",
    label: "Forest",
    icon: Sun,
    page: "#f2f5f1",
    surface: "#ffffff",
    sidebar: "#e4ebe1",
    tint: "#dfede3",
    accent: "#2c6e49",
    border: "#d3ded1",
  },
  {
    id: "royal",
    label: "Royal",
    icon: Sun,
    page: "#f6f3fb",
    surface: "#ffffff",
    sidebar: "#ebe4f7",
    tint: "#e9e1f8",
    accent: "#6d4ac4",
    border: "#dcd2ee",
  },
];

export default function DisplaySettings() {
  const { theme, setTheme } = useTheme();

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

        <div className="theme-grid">

          {themeOptions.map((t) => {

            const Icon = t.icon;

            return (
              <button
                key={t.id}
                type="button"
                className={
                  "theme-card" +
                  (theme === t.id ? " theme-card-active" : "")
                }
                aria-pressed={theme === t.id}
                onClick={() => setTheme(t.id)}
              >
                {/* Page background, then the card/header surface, the sidebar
                    and an accent-tinted panel — the four surfaces the theme
                    actually paints. */}
                <div
                  className="theme-card-preview"
                  style={{
                    background: t.page,
                    borderColor: theme === t.id ? t.accent : t.border,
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
                  <Icon size={14} style={{ color: theme === t.id ? t.accent : undefined }} />
                  <span>{t.label}</span>
                </div>
              </button>
            );

          })}

        </div>

      </div>

    </div>
  );
}
