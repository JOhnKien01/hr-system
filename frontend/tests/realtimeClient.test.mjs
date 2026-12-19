// The single socket client is plain JS so it can be exercised with a fake
// WebSocket in node --test (this repo has no DOM test runner).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createRealtimeClient, isValidEvent, EVENT_TYPES } from "../src/api/realtimeClient.js";
import { toWebSocketUrl } from "../src/api/apiBase.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.resolve(here, `../src/${name}`), "utf8");

class FakeWebSocket {
  static all = [];
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.sent = [];
    FakeWebSocket.all.push(this);
  }
  emit(value) { this.onmessage?.({ data: typeof value === "string" ? value : JSON.stringify(value) }); }
  close() { this.readyState = 3; this.onclose?.({}); }
}

function timers() {
  let seq = 0;
  const jobs = new Map();
  return {
    setTimeoutFn(fn, ms) { const id = ++seq; jobs.set(id, { fn, ms }); return id; },
    clearTimeoutFn(id) { jobs.delete(id); },
    count() { return jobs.size; },
    nextDelay() { return [...jobs.values()][0]?.ms; },
    runNext() { const [id, job] = [...jobs][0] || []; if (id === undefined) return false; jobs.delete(id); job.fn(); return true; },
  };
}

const event = (id, type = "employee.updated") => ({
  type, payload: { id }, timestamp: "2026-11-19T00:00:00.000Z", eventId: id,
});

test("only well-formed, known events are accepted", () => {
  assert.equal(isValidEvent(event("a")), true);
  assert.equal(isValidEvent({ ...event("b"), type: "drop_tables" }), false);
  assert.equal(isValidEvent({ ...event("c"), eventId: undefined }), false);
  assert.equal(isValidEvent({ ...event("d"), timestamp: "not-a-date" }), false);
  assert.equal(isValidEvent({ ...event("e"), payload: null }), false);
  assert.equal(EVENT_TYPES.length, 11);
  assert.ok(EVENT_TYPES.includes("account.permissions_changed"));
});

test("a received event is dispatched once; duplicates and malformed frames are ignored", () => {
  FakeWebSocket.all = [];
  const got = [];
  const t = timers();
  const client = createRealtimeClient({ url: "ws://test/ws", WebSocketImpl: FakeWebSocket, onEvent: (e) => got.push(e), ...t });
  client.start();
  const ws = FakeWebSocket.all[0];
  assert.equal(ws.url, "ws://test/ws");
  ws.emit(event("1"));
  ws.emit(event("1")); // same eventId, e.g. delivered twice
  ws.emit("{not json");
  ws.emit({ ...event("2"), type: "unknown.event" });
  ws.emit(event("3"));
  assert.deepEqual(got.map((e) => e.eventId), ["1", "3"]);
  client.stop();
});

test("close reconnects with backoff and reports a reconnect exactly once", () => {
  FakeWebSocket.all = [];
  const t = timers();
  const reconnects = [];
  const statuses = [];
  const client = createRealtimeClient({
    url: "ws://test/ws", WebSocketImpl: FakeWebSocket,
    onReconnect: () => reconnects.push(true), onStatus: (s) => statuses.push(s),
    minDelay: 1000, maxDelay: 4000, ...t,
  });
  client.start();
  assert.deepEqual(statuses.slice(0, 1), ["connecting"]);
  FakeWebSocket.all[0].onopen();
  assert.deepEqual(statuses.slice(0, 2), ["connecting", "open"]);
  FakeWebSocket.all[0].close();
  assert.equal(t.count(), 1);
  assert.equal(t.nextDelay(), 1000);
  assert.ok(statuses.includes("closed"));
  assert.equal(reconnects.length, 0);

  t.runNext(); // reconnect attempt
  assert.equal(FakeWebSocket.all.length, 2);
  FakeWebSocket.all[1].onopen();
  assert.equal(reconnects.length, 1);
  FakeWebSocket.all[1].close();
  assert.equal(t.nextDelay(), 1000, "a successful connection resets the backoff");
  client.stop();
});

test("consecutive failed attempts back off exponentially up to the cap", () => {
  FakeWebSocket.all = [];
  const t = timers();
  const client = createRealtimeClient({
    url: "ws://test/ws", WebSocketImpl: FakeWebSocket,
    minDelay: 1000, maxDelay: 2500, ...t,
  });
  client.start();
  FakeWebSocket.all[0].close();
  assert.equal(t.nextDelay(), 1000);
  t.runNext(); FakeWebSocket.all[1].close();
  assert.equal(t.nextDelay(), 2000);
  t.runNext(); FakeWebSocket.all[2].close();
  assert.equal(t.nextDelay(), 2500, "capped");
  client.stop();
});

test("stop cancels pending reconnects and closes the socket", () => {
  FakeWebSocket.all = [];
  const t = timers();
  const client = createRealtimeClient({ url: "ws://test/ws", WebSocketImpl: FakeWebSocket, ...t });
  client.start();
  const ws = FakeWebSocket.all[0];
  client.stop();
  assert.equal(ws.readyState, 3);
  assert.equal(t.count(), 0);
  ws.close(); // late close must not schedule another attempt
  assert.equal(t.count(), 0);
});

test("the WebSocket URL follows the REST base without a second config system", () => {
  assert.equal(toWebSocketUrl("/api"), "ws://localhost:5173/ws");
  assert.equal(toWebSocketUrl("http://host:5000/api/"), "ws://host:5000/ws");
  assert.equal(toWebSocketUrl("https://hris.example/api"), "wss://hris.example/ws");
});

test("the app uses one provider, targeted refreshes and the existing notification bus", () => {
  const provider = read("context/RealtimeProvider.jsx");
  const layout = read("layout/mainlayout.jsx");
  const vite = fs.readFileSync(path.resolve(here, "../vite.config.js"), "utf8");
  assert.match(provider, /createRealtimeClient\(\{/);
  assert.equal((provider.match(/createRealtimeClient\(\{/g) || []).length, 1);
  assert.match(provider, /refreshRef\.current\(keys\)/);
  assert.match(provider, /refreshRef\.current\(\);/, "reconnect re-fetches all mounted loaders");
  assert.match(provider, /new Event\("notifications-changed"\)/);
  assert.match(provider, /case "account\.permissions_changed":\s*return \["account"\];/);
  assert.match(provider, /useRefresh\(\)/);
  assert.equal((layout.match(/<RealtimeProvider>/g) || []).length, 1);
  assert.match(vite, /'\/ws':[\s\S]*ws: true/);
});

test("refresh keys are registered in the affected modules only", () => {
  const expected = [
    ["pages/Employees.jsx", '"employees"'],
    ["pages/ContractofService.jsx", '"contracts"'],
    ["pages/Dashboard.jsx", '"dashboard"'],
    ["pages/EmployeeProfile.jsx", '"employee-detail"'],
    ["components/leave/LeaveRecordsTab.jsx", '"leave"'],
    ["pages/Archive.jsx", '"archive"'],
    ["pages/TrashBin.jsx", '"trash"'],
  ];
  for (const [file, key] of expected) {
    assert.match(read(file), new RegExp(`useRegisterRefresh\\(\\s*${key.replace(/"/g, '"')}`), file);
  }
});
