// utils/useAutoRefresh.js
//
// Polls a data-loading function in the background so important pages
// (Dashboard, Employees, ...) stay up to date without a manual refresh.
//
// Behavior:
//   * Runs on an interval AND refreshes immediately when the tab becomes
//     visible again (no point polling a hidden tab).
//   * Skips a tick if the previous refresh is still in flight, so slow
//     requests never stack up.
//   * Never touches loading state — background polls must not flash
//     spinners or blank the UI. Pass `{ silent: true }` from your loader.
//   * The refresh function is read via a ref, so you can pass a fresh
//     closure every render without re-creating the interval.
//
// Usage:
//   const load = useCallback(async ({ silent } = {}) => { ... }, []);
//   useEffect(() => { load(); }, [load]);
//   useAutoRefresh(() => load({ silent: true }), 30000);

import { useEffect, useRef, useState } from "react";

// Tune without editing code: VITE_AUTO_REFRESH_MS (default 30s).
const DEFAULT_INTERVAL_MS = Number(import.meta.env.VITE_AUTO_REFRESH_MS) || 30000;

// Returns a boolean that flips true while a background refresh is running,
// for use by a live/pulse indicator. It is false while idle.
export function useAutoRefresh(refreshFn, intervalMs = DEFAULT_INTERVAL_MS) {
  const refreshFnRef = useRef(refreshFn);
  const inFlightRef = useRef(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Keep the latest refresh function on the ref after each render so the
  // window below never needs to be re-created when refreshFn changes.
  useEffect(() => {
    refreshFnRef.current = refreshFn;
  }, [refreshFn]);

  useEffect(() => {
    let active = true;

    const tick = async () => {
      // Skip when the tab is hidden, the effect was cleaned up, or a
      // previous refresh hasn't finished yet.
      if (!active || inFlightRef.current || document.visibilityState !== "visible") {
        return;
      }

      inFlightRef.current = true;
      setIsRefreshing(true);
      try {
        await refreshFnRef.current();
      } catch {
        // Background refreshes must never crash the page — the visible
        // error state is handled by the loader itself.
      } finally {
        inFlightRef.current = false;
        if (active) setIsRefreshing(false);
      }
    };

    const timer = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [intervalMs]);

  return isRefreshing;
}