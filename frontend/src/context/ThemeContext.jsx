import { useCallback, useEffect, useRef, useState } from "react";

import { ThemeContext } from "./theme-context";
import { getPreferences, updatePreferences } from "../api/accountApi";
import {
  normalizeRefreshPreferences,
  normalizeTheme,
} from "../utils/refreshPreferences.js";

// Theme and refresh settings share one JSON column on the user row (see
// /api/account/preferences). This provider is the single owner of that object:
// every setter writes the whole preferences value, so saving one setting can
// never erase another. Values are per user, never localStorage.
const LEGACY_STORAGE_KEYS = [
  "dotr-theme",
  "dotr-theme-light",
  "dotr-theme-dark",
];

const DEFAULT_PREFERENCES = normalizeRefreshPreferences(null);

export function ThemeProvider({ children }) {
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  // Runtime-only sync stamp; it is shown in Settings but is not a preference.
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  // True right after preferences load, so the persist effect does not write
  // those same values back before any user change.
  const skipNextPersistRef = useRef(false);

  useEffect(() => {
    for (const key of LEGACY_STORAGE_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* Storage unavailable; nothing to clean up. */
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const saved = await getPreferences();
        if (cancelled || !saved) return;

        const next = normalizeRefreshPreferences(saved);
        setPreferences(next);

        // Normalize values saved by older builds in place so the raw JSON
        // stops carrying removed themes or unsupported intervals.
        if (JSON.stringify(next) !== JSON.stringify(saved)) {
          updatePreferences(next).catch(() => {
            /* best-effort; the session already runs on normalized values */
          });
        }
      } catch {
        /* use the safe defaults until the profile is loaded */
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

  useEffect(() => {
    if (!prefsLoaded) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }

    updatePreferences(preferences).catch(() => {
      /* best-effort; the in-memory setting still applies this session */
    });
  }, [preferences, prefsLoaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", preferences.theme);
  }, [preferences.theme]);

  const setTheme = useCallback((name) => {
    const theme = normalizeTheme(name);
    setPreferences((current) => ({ ...current, theme }));
  }, []);

  const setAutoRefreshEnabled = useCallback((enabled) => {
    setPreferences((current) => ({
      ...current,
      autoRefreshEnabled: Boolean(enabled),
    }));
  }, []);

  const setRefreshIntervalMs = useCallback((intervalMs) => {
    const next = normalizeRefreshPreferences({
      ...DEFAULT_PREFERENCES,
      refreshIntervalMs: intervalMs,
    }).refreshIntervalMs;
    setPreferences((current) => ({ ...current, refreshIntervalMs: next }));
  }, []);

  return (
    <ThemeContext.Provider
      value={{ ...preferences, lastSyncedAt, setTheme, setAutoRefreshEnabled, setRefreshIntervalMs, setLastSyncedAt }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
