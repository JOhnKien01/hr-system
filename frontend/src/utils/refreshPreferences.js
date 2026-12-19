// Theme preferences live here (persisted on the user preferences JSON via
// ThemeContext). The automatic refresh scheduler was removed in favor of the
// WebSocket realtime push, so only the theme is normalized now.
export const THEMES = ["light", "blue", "dark"];
const DEFAULT_THEME = "light";

export const normalizeTheme = (value) => {
  const name = String(value ?? "").trim().toLowerCase();
  return THEMES.includes(name) ? name : DEFAULT_THEME;
};

// Email notifications are on by default. Only an explicit false disables them,
// so accounts created before this setting existed keep receiving digests.
export const normalizeEmailNotifications = (value) => value !== false && value !== 0 && value !== 'false' && value !== '0';

export function normalizeRefreshPreferences(prefs) {
  const saved = prefs && typeof prefs === "object" && !Array.isArray(prefs)
    ? prefs
    : {};
  return {
    theme: normalizeTheme(saved.theme),
    emailNotifications: normalizeEmailNotifications(saved.emailNotifications),
  };
}
