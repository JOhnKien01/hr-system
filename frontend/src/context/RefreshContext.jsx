/* eslint-disable react-refresh/only-export-components -- hooks are part of this context's public API */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useAutoRefreshPreferences } from "../hooks/useAutoRefreshPreferences.js";

// Centralized refresh bus: pages register a silent data loader under a key;
// the navbar button runs those loaders on demand. WebSocket events from
// RealtimeProvider trigger targeted refreshes; this bus owns the manual run
// and the queue, so runs never overlap and a request made while a run is
// already in progress still runs when that run finishes.
const RefreshContext = createContext(null);

export function RefreshProvider({ children }) {
  const { lastSyncedAt, setLastSyncedAt } = useAutoRefreshPreferences();

  const registryRef = useRef(new Map());
  const chainRef = useRef(Promise.resolve(false));
  const [isRefreshing, setIsRefreshing] = useState(false);

  const register = useCallback((key, fn) => {
    registryRef.current.set(key, fn);
    return () => registryRef.current.delete(key);
  }, []);

  // Runs are chained, never overlapped: a refresh requested while another
  // run is in flight waits for it, then runs its own keys. Targets are
  // resolved when the run starts so a loader registered during the wait is
  // still picked up. Returns true only when every registered loader resolved,
  // so the caller can show success/error feedback. Silent loaders never flip
  // page spinners.
  const refresh = useCallback(
    (keys) => {
      const requested = keys
        ? Array.isArray(keys)
          ? keys
          : [keys]
        : null;

      const run = async () => {
        const targets = requested ?? Array.from(registryRef.current.keys());
        const fns = targets.map((key) => registryRef.current.get(key)).filter(Boolean);
        if (fns.length === 0) return false;

        setIsRefreshing(true);
        try {
          const results = await Promise.allSettled(
            fns.map((fn) => fn({ silent: true })),
          );
          const succeeded = results.every((result) => result.status === "fulfilled");
          if (succeeded) setLastSyncedAt(new Date().toISOString());
          return succeeded;
        } finally {
          setIsRefreshing(false);
        }
      };

      const next = chainRef.current.then(run, run);
      chainRef.current = next.catch(() => false);
      return next;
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
