// One WebSocket client per app. There is deliberately no CRUD here: an event
// is only a hint to re-fetch authoritative data through the existing REST API.
import { REALTIME_URL } from "./apiBase.js";

export const EVENT_TYPES = Object.freeze([
  "employee.created", "employee.updated", "employee.deleted",
  "leave.created", "leave.updated", "leave.status_changed",
  "client.created", "client.updated", "client.deleted",
  "notification.created",
  "account.permissions_changed",
]);

export function isValidEvent(value) {
  return Boolean(
    value && typeof value === "object" &&
    EVENT_TYPES.includes(value.type) &&
    value.payload && typeof value.payload === "object" &&
    typeof value.timestamp === "string" && !Number.isNaN(Date.parse(value.timestamp)) &&
    typeof value.eventId === "string" && value.eventId.length > 0,
  );
}

export function createRealtimeClient({
  url = REALTIME_URL,
  WebSocketImpl,
  onEvent = () => {},
  onReconnect = () => {},
  onStatus = () => {},
  minDelay = 1000,
  maxDelay = 30000,
  dedupeLimit = 500,
  setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
  clearTimeoutFn = (id) => clearTimeout(id),
} = {}) {
  let socket = null;
  let timer = null;
  let attempts = 0;
  let started = false;
  let everConnected = false;
  const seen = new Set();

  const status = (value) => onStatus(value);

  function scheduleReconnect() {
    if (!started || timer !== null) return;
    const delay = Math.min(maxDelay, minDelay * 2 ** attempts);
    attempts += 1;
    timer = setTimeoutFn(() => {
      timer = null;
      if (started) connect();
    }, delay);
  }

  function connect() {
    const Impl = WebSocketImpl || globalThis.WebSocket;
    if (!Impl) { status("unsupported"); return; }
    status(attempts > 0 ? "reconnecting" : "connecting");
    try {
      socket = new Impl(url);
    } catch {
      socket = null;
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      const wasReconnect = everConnected;
      everConnected = true;
      attempts = 0;
      status("open");
      if (wasReconnect) onReconnect();
    };

    socket.onmessage = (message) => {
      let event;
      try { event = JSON.parse(message.data); } catch { return; }
      if (!isValidEvent(event)) return;
      if (seen.has(event.eventId)) return; // duplicate delivery
      seen.add(event.eventId);
      if (seen.size > dedupeLimit) seen.delete(seen.values().next().value);
      onEvent(event);
    };

    socket.onerror = () => { /* onclose always follows; reconnect there */ };

    socket.onclose = () => {
      if (socket) { socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null; }
      socket = null;
      status("closed");
      scheduleReconnect(); // 401 on a stale session just retries with backoff
    };
  }

  return {
    start() {
      if (started) return;
      started = true;
      attempts = 0;
      connect();
    },
    stop() {
      started = false;
      if (timer !== null) { clearTimeoutFn(timer); timer = null; }
      if (socket) {
        const dead = socket;
        socket = null;
        dead.onmessage = dead.onclose = dead.onerror = null;
        // Avoid "WebSocket is closed before the connection is established"
        // when stop() runs while the socket is still CONNECTING (common under
        // React StrictMode double-mount in dev). Defer the close until open.
        if (dead.readyState === 0) { // CONNECTING
          dead.onopen = () => { try { dead.close(); } catch { /* already gone */ } };
        } else {
          dead.onopen = null;
          try { dead.close(); } catch { /* already gone */ }
        }
      }
      status("stopped");
    },
    get status() { return started ? (socket ? "open" : "closed") : "stopped"; },
  };
}
