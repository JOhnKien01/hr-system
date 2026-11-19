import { useCallback, useEffect, useState } from "react";
import { getAccount } from "../api/accountApi";
import { AccountContext } from "./account";

// Single source of truth for the signed-in account profile. Loaded once per
// layout mount; ProfileSetting calls reload() after a successful save so the
// sidebar and navbar refresh without a page reload.
export function AccountProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const data = await getAccount();
      setAccount(data);
      setError("");
      return data;
    } catch (err) {
      setError(err.message || "Couldn't load account information.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch, same pattern as Dashboard
    reload();
  }, [reload]);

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
