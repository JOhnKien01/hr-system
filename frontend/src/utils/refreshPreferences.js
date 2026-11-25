// Refresh preferences live on the signed-in user's preferences JSON, next to
// the theme. Keep the allowed intervals in one place so the settings dropdown
// and the scheduler cannot drift apart.
export const REFRESH_INTERVAL_OPTIONS = [
  { value: 30000, label: "30 seconds" },
  { value: 45000, label: "45 seconds" },
  { value: 60000, label: "60 seconds" },
  { value: 120000, label: "2 minutes" },
  { value: 300000, label: "5 minutes" },
];

export const DEFAULT_REFRESH_INTERVAL_MS = 60000;

const THEMES = ["light", "blue"];
const DEFAULT_THEME = "light";

export const normalizeTheme = (value) => {
  const name = String(value ?? "").trim().toLowerCase();
  return THEMES.includes(name) ? name : DEFAULT_THEME;
};

// Stored preferences predate this build and may be malformed; normalize every
// field before it reaches a context or a timer.
export function normalizeRefreshPreferences(prefs) {
  const saved = prefs && typeof prefs === "object" && !Array.isArray(prefs)
    ? prefs
    : {};
  const theme = normalizeTheme(saved.theme);
  const savedInterval = Number(saved.refreshIntervalMs);
  const supported = REFRESH_INTERVAL_OPTIONS.some(
    (option) => option.value === savedInterval,
  );

  return {
    theme,
    autoRefreshEnabled:
      typeof saved.autoRefreshEnabled === "boolean"
        ? saved.autoRefreshEnabled
        : true,
    refreshIntervalMs: supported
      ? savedInterval
      : DEFAULT_REFRESH_INTERVAL_MS,
  };
}
