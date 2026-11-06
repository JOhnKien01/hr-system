import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { getPreferences, updatePreferences } from "../api/accountApi";

const ThemeContext = createContext();

// Single source of truth for the whole application. Themes are applied by
// setting data-theme on <html>; every colour lives in global.css as a token.
const THEME_STORAGE_KEY = "dotr-theme";

const themes = ["light", "dark", "blue", "midnight", "forest", "royal"];

const DEFAULT_THEME = "light";

// "Dark Mode" is a shortcut to the dark themes, not separate state. Every
// theme belongs to one side of the navbar switch, and the switch returns to
// whichever theme the user last picked on that side in Display -> Theme. So
// turning dark mode off restores a chosen Blue/Forest/Royal instead of
// dropping everyone back to "light", and turning it on honours a chosen
// Midnight instead of forcing "dark".
const DARK_THEMES = ["dark", "midnight"];

const LIGHT_THEMES = themes.filter((name) => !DARK_THEMES.includes(name));

const THEME_MEMORY_KEYS = {
  light: "dotr-theme-light",
  dark: "dotr-theme-dark",
};

const DEFAULT_BY_SIDE = {
  light: "light",
  dark: "dark",
};

const isDarkTheme = (name) => DARK_THEMES.includes(name);

const sideOfTheme = (name) => (isDarkTheme(name) ? "dark" : "light");

function readStoredTheme(key, fallback, allowed) {
  try {
    const saved = localStorage.getItem(key);

    return allowed.includes(saved) ? saved : fallback;
  } catch {
    // Storage unavailable (private mode). Fall back to the default.
    return fallback;
  }
}

// Applied before React mounts so the first paint already has the right theme.
const initialTheme = readStoredTheme(THEME_STORAGE_KEY, DEFAULT_THEME, themes);

// The theme each side of the switch remembers. Seeded from the saved theme, so
// someone who left the app on Forest still gets Forest back when they turn
// dark mode off again.
const initialThemeMemory = {
  light: readStoredTheme(
    THEME_MEMORY_KEYS.light,
    sideOfTheme(initialTheme) === "light" ? initialTheme : DEFAULT_BY_SIDE.light,
    LIGHT_THEMES,
  ),
  dark: readStoredTheme(
    THEME_MEMORY_KEYS.dark,
    sideOfTheme(initialTheme) === "dark" ? initialTheme : DEFAULT_BY_SIDE.dark,
    DARK_THEMES,
  ),
};

document.documentElement.setAttribute("data-theme", initialTheme);

export function ThemeProvider({ children }) {

  const [theme, setTheme] = useState(initialTheme);
  const [themeMemory, setThemeMemory] = useState(initialThemeMemory);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  // Load preferences from the user database on mount (overrides localStorage
  // cache when the server has a saved value).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const prefs = await getPreferences();
        if (cancelled || !prefs) return;
        if (prefs.theme && themes.includes(prefs.theme)) {
          setTheme(prefs.theme);
        }
        if (prefs.themeMemory && typeof prefs.themeMemory === "object") {
          setThemeMemory((prev) => ({ ...prev, ...prefs.themeMemory }));
        }
      } catch {
        /* fall through to localStorage cache */
      } finally {
        if (!cancelled) setPrefsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist preferences to the user database whenever they change (after the
  // initial load completes, so we don't overwrite with stale defaults).
  useEffect(() => {
    if (!prefsLoaded) return;
    updatePreferences({ theme, themeMemory }).catch(() => {
      /* best-effort; localStorage cache still holds the value */
    });
  }, [theme, themeMemory, prefsLoaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Persistence is a nicety; the theme still applies for this session.
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_MEMORY_KEYS.light, themeMemory.light);
      localStorage.setItem(THEME_MEMORY_KEYS.dark, themeMemory.dark);
    } catch {
      // Same as above — the in-memory pair still drives the switch.
    }
  }, [themeMemory]);

  // Picking a theme in Display -> Theme applies it and records it as that
  // side's preference for the navbar switch.
  const setThemeByName = useCallback((name) => {
    if (!themes.includes(name)) {
      return;
    }

    setTheme(name);

    const side = sideOfTheme(name);

    setThemeMemory((previous) =>
      previous[side] === name ? previous : { ...previous, [side]: name },
    );
  }, []);

  // Navbar Dark Mode switch: on -> the dark theme the user picked, off -> the
  // light theme the user picked.
  const toggleTheme = useCallback(() => {
    setTheme((previous) => {
      const otherSide = sideOfTheme(previous) === "dark" ? "light" : "dark";

      return themeMemory[otherSide];
    });
  }, [themeMemory]);

  const isDarkMode = isDarkTheme(theme);

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme: setThemeByName, toggleTheme, isDarkMode }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
