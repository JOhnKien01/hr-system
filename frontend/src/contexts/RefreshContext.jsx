/* eslint-disable react-refresh/only-export-components -- hooks are part of this context's public API */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useAutoRefreshPreferences } from "../hooks/useAutoRefreshPreferences.js";

// Centralized refresh bus: pages register a silent data loader under a key;
// the configured scheduler and the navbar button run those loaders. There is
// only one poll and one in-flight guard, so a manual click can never overlap
// an automatic tick (or a second manual click).
const RefreshContext = createContext(null);

const hasFocusedEditable = () => {
  const element = document.activeElement;
  return Boolean(
    element?.matches?.("input, textarea, select, [contenteditable]"),
  );
};

export function RefreshProvider({ children }) {
  const {
    autoRefreshEnabled,
    refreshIntervalMs,
    lastSyncedAt,
    setLastSyncedAt,
  } = useAutoRefreshPreferences();

  const registryRef = useRef(new Map());
  const inFlightRef = useRef(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [nextRefreshAt, setNextRefreshAt] = useState(null);

  const register = useCallback((key, fn) => {
    registryRef.current.set(key, fn);
    return () => registryRef.current.delete(key);
  }, []);

  // Returns true only when every registered loader resolved, so the caller
  // can show success/error feedback. Silent loaders never flip page spinners.
  const refresh = useCallback(
    async (keys) => {
      if (inFlightRef.current) return false;
      const targets = keys
        ? Array.isArray(keys)
          ? keys
          : [keys]
        : Array.from(registryRef.current.keys());
      const fns = targets.map((key) => registryRef.current.get(key)).filter(Boolean);
      if (fns.length === 0) return false;

      inFlightRef.current = true;
      setIsRefreshing(true);
      let succeeded;
      try {
        const results = await Promise.allSettled(
          fns.map((fn) => fn({ silent: true })),
        );
        succeeded = results.every((result) => result.status === "fulfilled");
        if (succeeded) setLastSyncedAt(new Date().toISOString());
      } finally {
        inFlightRef.current = false;
        setIsRefreshing(false);
      }
      return succeeded;
    },
    [setLastSyncedAt],
  );

  const refreshAll = useCallback(() => refresh(), [refresh]);

  useEffect(() => {
    if (!autoRefreshEnabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNextRefreshAt(null);
      return undefined;
    }

    let active = true;

    const tick = async () => {
      // Hidden tabs, focused form fields and overlapping runs are skipped.
      if (
        !active ||
        document.visibilityState !== "visible" ||
        inFlightRef.current ||
        hasFocusedEditable()
      ) {
        return;
      }
      await refresh();
      if (active) setNextRefreshAt(Date.now() + refreshIntervalMs);
    };

    // Changing the interval restarts the window immediately.
    setNextRefreshAt(Date.now() + refreshIntervalMs);
    const timer = setInterval(tick, refreshIntervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      setNextRefreshAt(null);
    };
  }, [autoRefreshEnabled, refreshIntervalMs, refresh]);

  const value = useMemo(
    () => ({
      register,
      refresh,
      refreshAll,
      isRefreshing,
      lastSyncedAt,
      nextRefreshAt,
    }),
    [register, refresh, refreshAll, isRefreshing, lastSyncedAt, nextRefreshAt],
  );
  return <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>;
}

export function useRefresh() {
  const ctx = useContext(RefreshContext);
  if (!ctx) throw new Error("useRefresh must be used within RefreshProvider");
  return ctx;
}

export function useRegisterRefresh(key, fn) {
  const { register } = useRefresh();
  useEffect(() => register(key, fn), [register, key, fn]);
}
