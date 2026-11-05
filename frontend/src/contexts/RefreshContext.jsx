import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

// Centralized refresh bus: pages register a silent data loader under a key;
// mutations and the 60s background poll call refresh() to re-run affected loaders.
const RefreshContext = createContext(null);

const DEFAULT_INTERVAL_MS = Number(import.meta.env.VITE_REFRESH_INTERVAL_MS) || 60000;

export function RefreshProvider({ children }) {
  const registryRef = useRef(new Map());
  const inFlightRef = useRef(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const register = useCallback((key, fn) => {
    registryRef.current.set(key, fn);
    return () => registryRef.current.delete(key);
  }, []);

  const refresh = useCallback(async (keys) => {
    if (inFlightRef.current) return;
    const targets = keys
      ? (Array.isArray(keys) ? keys : [keys])
      : Array.from(registryRef.current.keys());
    const fns = targets.map((k) => registryRef.current.get(k)).filter(Boolean);
    if (fns.length === 0) return;
    inFlightRef.current = true;
    setIsRefreshing(true);
    try {
      await Promise.allSettled(fns.map((fn) => fn({ silent: true })));
    } finally {
      inFlightRef.current = false;
      setIsRefreshing(false);
    }
  }, []);

  const refreshAll = useCallback(() => refresh(), [refresh]);

  // 60s background poll, paused when tab hidden.
  useEffect(() => {
    let active = true;
    const tick = async () => {
      if (!active || document.visibilityState !== "visible" || inFlightRef.current) return;
      await refresh();
    };
    const timer = setInterval(tick, DEFAULT_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const value = useMemo(() => ({ register, refresh, refreshAll, isRefreshing }), [register, refresh, refreshAll, isRefreshing]);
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