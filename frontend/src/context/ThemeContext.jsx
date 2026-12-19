import { useCallback, useEffect, useRef, useState } from "react";

// Fired by api/authApi.js when a user signs in or out. Login and logout are
// client-side route changes, so this provider is never remounted; without
// this event the next account would inherit the previous account's theme.
export const AUTH_CHANGED_EVENT = "hris:auth-changed";

import { ThemeContext } from "./theme-context";
import { getPreferences, updatePreferences } from "../api/accountApi";
import {
  normalizeEmailNotifications,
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

  // Guards against an older response (from the previous account) landing after
  // a newer one (from the account that just signed in).
  const loadRequestRef = useRef(0);

  const loadPreferences = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    try {
      const saved = await getPreferences();
      if (requestId !== loadRequestRef.current) return;

      const next = normalizeRefreshPreferences(saved);
      // Loaded values are not user edits: never write them back.
      skipNextPersistRef.current = true;
      setPreferences(next);

      // Normalize values saved by older builds in place so the raw JSON
      // stops carrying removed themes or unsupported intervals.
      if (saved && JSON.stringify(next) !== JSON.stringify(saved)) {
        updatePreferences(next).catch(() => {
          /* best-effort; the session already runs on normalized values */
        });
      }
    } catch {
      /* use the safe defaults until the profile is loaded */
    } finally {
      if (requestId === loadRequestRef.current) {
        skipNextPersistRef.current = true;
        setPrefsLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    loadPreferences();

    const onAuthChanged = () => {
      // Signing out returns defaults (Light); signing in loads the new account's
      // own preferences. The sign-out request has already cleared the cookie.
      loadPreferences();
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      loadRequestRef.current += 1;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, [loadPreferences]);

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

  const setEmailNotifications = useCallback((value) => {
    setPreferences((current) => ({
      ...current,
      emailNotifications: normalizeEmailNotifications(value),
    }));
  }, []);

  return (
    <ThemeContext.Provider
      value={{ ...preferences, lastSyncedAt, setTheme, setEmailNotifications, setLastSyncedAt }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
