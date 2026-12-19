import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createRealtimeClient } from "../api/realtimeClient";
import { useRefresh } from "./RefreshContext";
import { useAccount } from "../context/account";

const RealtimeContext = createContext(null);

// Only the loaders actually affected by an event are re-run. A reconnect is
// broader because events sent while offline cannot be recovered.
export function eventToRefreshKeys(type) {
  switch (type) {
    case "employee.created":
    case "employee.updated":
    case "employee.deleted":
      return ["employees", "contracts", "dashboard", "employee-detail", "archive", "trash"];
    case "leave.created":
    case "leave.updated":
    case "leave.status_changed":
      return ["leave", "employee-detail"];
    case "client.created":
    case "client.updated":
    case "client.deleted":
      return ["clients"];
    case "account.permissions_changed":
      return ["account"];
    default:
      return [];
  }
}

export function RealtimeProvider({ children }) {
  const { account } = useAccount() || {};
  const signedIn = Boolean(account);
  const { refresh } = useRefresh();
  const [status, setStatus] = useState("idle");
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!signedIn) return undefined;
    const client = createRealtimeClient({
      onStatus: setStatus,
      onEvent: (event) => {
        const keys = eventToRefreshKeys(event.type);
        if (keys.length) refreshRef.current(keys);
        // Notifications already have their own cross-consumer bus; reuse it
        // instead of inventing a second notification state system.
        if (event.type === "notification.created") {
          window.dispatchEvent(new Event("notifications-changed"));
        }
      },
      onReconnect: () => {
        // Assume nothing about what was missed: re-run every mounted loader.
        refreshRef.current();
        window.dispatchEvent(new Event("notifications-changed"));
      },
    });
    client.start();
    return () => client.stop();
  }, [signedIn]);

  const value = useMemo(() => ({ status }), [status]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtime must be used within RealtimeProvider");
  return ctx;
}
