import { useCallback, useEffect, useRef, useState } from "react";
import { getAccount, readCachedAccount } from "../api/accountApi";
import { useRegisterRefresh } from "../contexts/RefreshContext";
import { AccountContext } from "./account";

const RETRY_MS = 5000;

// Single source of truth for the signed-in account profile. Loaded once per
// layout mount; ProfileSetting calls reload() after a successful save so the
// sidebar and navbar refresh without a page reload.
export function AccountProvider({ children }) {
  // Paint the last successful profile immediately (name, role, Google photo)
  // instead of initials/placeholders while /auth/me is re-checked.
  const [cached] = useState(readCachedAccount);
  const [account, setAccount] = useState(cached);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState("");
  const inFlightRef = useRef(false);

  const reload = useCallback(async () => {
    // One request at a time: the retry timer and the "online" listener can
    // both fire around a network change.
    if (inFlightRef.current) return null;
    inFlightRef.current = true;
    try {
      const data = await getAccount();
      setAccount(data);
      setError("");
      return data;
    } catch (err) {
      setError(err.message || "Couldn't load account information.");
      return null;
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch, same pattern as Dashboard
    reload();
  }, [reload]);

  // /auth/me can answer late (or not at all) right after a network change.
  // Retry until a real account arrives; the cached profile above keeps the UI
  // usable meanwhile, and a successful load caches the fresh profile.
  useEffect(() => {
    if (account?.email) return undefined;
    let active = true;
    let timer = null;
    const attempt = async () => {
      if (!active) return;
      const data = await reload();
      if (!active || data?.email) return;
      timer = setTimeout(attempt, RETRY_MS);
    };
    timer = setTimeout(attempt, RETRY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [account?.email, reload]);

  // The socket already re-runs every registered loader when it reconnects
  // (RealtimeProvider.onReconnect), so a network change that recovers the
  // socket also reloads the profile — no profile-specific socket event needed.
  useRegisterRefresh("account", reload);

  // Re-fetch the account (and its Google picture URL) after a network drop so a
  // stale/failed avatar gets a fresh chance to load on reconnect.
  useEffect(() => {
    const retry = () => {
      reload();
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [reload]);

  return (
    <AccountContext.Provider value={{ account, loading, error, reload }}>
      {children}
    </AccountContext.Provider>
  );
}
