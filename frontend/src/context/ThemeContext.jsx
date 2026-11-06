import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { getPreferences, updatePreferences } from "../api/accountApi";

const ThemeContext = createContext();

// Theme preferences are intentionally NOT stored in localStorage. They belong
// to the signed-in user, so seeds for the next user must always come from the
// user record — never from the browser's previous session.
const LEGACY_STORAGE_KEYS = [
  "dotr-theme",
  "dotr-theme-light",
  "dotr-theme-dark",
];

const themes = ["light", "dark", "blue", "midnight", "forest", "royal"];

const DEFAULT_THEME = "light";

// "Dark Mode" is a shortcut to the dark themes, not separate state. Every
// theme belongs to one side of the navbar switch, and the switch returns to
// whichever theme the user last picked on that side in Display -> Theme. So
// turning dark mode off restores a chosen Blue/Forest/Royal instead of
// dropping everyone back to "light", and turning it on honours a chosen
// Midnight instead of forcing "dark".
const DARK_THEMES = ["dark", "midnight"];

const DEFAULT_BY_SIDE = {
  light: "light",
  dark: "dark",
};

const isDarkTheme = (name) => DARK_THEMES.includes(name);

const sideOfTheme = (name) => (isDarkTheme(name) ? "dark" : "light");

export function ThemeProvider({ children }) {

  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [themeMemory, setThemeMemory] = useState(() => ({ ...DEFAULT_BY_SIDE }));
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  // True right after preferences are loaded from the user record, so the
  // persist effect below does not immediately write those same values back.
  const skipNextPersistRef = useRef(false);

  // Remove the old global theme cache once. It caused a sign-in to inherit
  // whatever theme a previous user on this browser happened to pick.
  useEffect(() => {
    for (const key of LEGACY_STORAGE_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* Storage unavailable; nothing to clean up. */
      }
    }
  }, []);

  // Load preferences from the user database on mount.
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
        /* use the safe default until the profile is loaded */
      } finally {
        if (!cancelled) {
          skipNextPersistRef.current = true;
          setPrefsLoaded(true);
        }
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
    // The values just loaded from the user record were applied, not chosen —
    // don't write them back.
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    updatePreferences({ theme, themeMemory }).catch(() => {
      /* best-effort; theme changes still apply for this session */
    });
  }, [theme, themeMemory, prefsLoaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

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
