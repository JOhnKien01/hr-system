import { Sun, Moon, Palette } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import "../styles/components/DisplaySettings.css";

const themeOptions = [
  { id: "light", label: "Light", icon: Sun, bg: "#f4f7fb", fg: "#0f172a", accent: "#2563eb" },
  { id: "dark", label: "Dark", icon: Moon, bg: "#0f172a", fg: "#f8fafc", accent: "#60a5fa" },
  { id: "blue", label: "Blue", icon: Sun, bg: "#f0f5ff", fg: "#0c1b3a", accent: "#2563eb" },
  { id: "midnight", label: "Midnight", icon: Moon, bg: "#0a0e1a", fg: "#e2e8f0", accent: "#818cf8" },
  { id: "forest", label: "Forest", icon: Sun, bg: "#f0faf4", fg: "#0a2e1c", accent: "#16a34a" },
  { id: "royal", label: "Royal", icon: Sun, bg: "#f5f0ff", fg: "#1a0a3e", accent: "#7c3aed" },
];

export default function DisplaySettings() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="display-settings-page">

      <div className="display-header">
        <h1>Display</h1>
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
                onClick={() => setTheme(t.id)}
              >
                <div
                  className="theme-card-preview"
                  style={{ background: t.bg, borderColor: theme === t.id ? t.accent : "transparent" }}
                >
                  <div
                    className="theme-card-mini-header"
                    style={{ background: t.fg, opacity: 0.15 }}
                  />
                  <div className="theme-card-mini-row">
                    <div className="theme-card-mini-sidebar" style={{ background: t.accent, opacity: 0.25 }} />
                    <div className="theme-card-mini-content" style={{ background: t.fg, opacity: 0.08 }} />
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
