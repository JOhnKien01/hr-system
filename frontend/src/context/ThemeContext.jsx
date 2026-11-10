import { useCallback, useEffect, useRef, useState } from "react";

import { ThemeContext } from "./theme-context";
import { getPreferences, updatePreferences } from "../api/accountApi";

// Theme preferences are intentionally NOT stored in localStorage. They belong
// to the signed-in user, so seeds for the next user must always come from the
// user record — never from the browser's previous session. The legacy keys are
// deleted for browsers that still carry a value from an older build.
const LEGACY_STORAGE_KEYS = [
  "dotr-theme",
  "dotr-theme-light",
  "dotr-theme-dark",
];

// Only two themes ship: the neutral Light palette (default) and the DOTr Blue
// palette. Dark, Midnight, Forest and Royal were removed along with their
// `[data-theme]` blocks in global.css — there is nothing left to render them.
const THEMES = ["light", "blue"];

const DEFAULT_THEME = "light";

// Saved preferences are user data and can predate this build, so every read
// and every set passes through here: a removed or unknown theme resolves to
// Light instead of leaving <html data-theme> pointing at a palette that no
// longer exists.
function normalizeTheme(value) {
  const name = String(value ?? "").trim().toLowerCase();

  return THEMES.includes(name) ? name : DEFAULT_THEME;
}

export function ThemeProvider({ children }) {

  const [theme, setTheme] = useState(DEFAULT_THEME);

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

        const saved = prefs.theme;

        const next = normalizeTheme(saved);

        setTheme(next);

        // A record saved as dark/midnight/forest/royal is migrated in place,
        // so the removed value does not linger in the preferences JSON.
        if (saved != null && String(saved).trim().toLowerCase() !== next) {
          updatePreferences({ theme: next }).catch(() => {
            /* best-effort; the session already runs on the normalised theme */
          });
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

  // Persist the theme to the user database whenever it changes (after the
  // initial load completes, so we don't overwrite with stale defaults).
  useEffect(() => {
    if (!prefsLoaded) return;

    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }

    updatePreferences({ theme }).catch(() => {
      /* best-effort; theme changes still apply for this session */
    });
  }, [theme, prefsLoaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Picking a theme in Appearance & Preferences applies it.
  const setThemeByName = useCallback((name) => {
    setTheme(normalizeTheme(name));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme: setThemeByName }}>
      {children}
    </ThemeContext.Provider>
  );
}
