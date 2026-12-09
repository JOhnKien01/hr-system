/* eslint-disable react-refresh/only-export-components -- hooks are part of this context's public API */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useAutoRefreshPreferences } from "../hooks/useAutoRefreshPreferences.js";

// Centralized refresh bus: pages register a silent data loader under a key;
// the navbar button runs those loaders on demand. WebSocket events from
// RealtimeProvider trigger targeted refreshes; this bus owns the manual run
// and the in-flight guard, so a manual click can never overlap itself.
const RefreshContext = createContext(null);

export function RefreshProvider({ children }) {
  const { lastSyncedAt, setLastSyncedAt } = useAutoRefreshPreferences();

  const registryRef = useRef(new Map());
  const inFlightRef = useRef(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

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

  const value = useMemo(
    () => ({ register, refresh, refreshAll, isRefreshing, lastSyncedAt }),
    [register, refresh, refreshAll, isRefreshing, lastSyncedAt],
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
