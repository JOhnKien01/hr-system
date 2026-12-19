// Client mode: the Electron preload exposes the server origin the UI was loaded
// from, and the API lives under /api on that origin.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const apiBaseUrl = pathToFileURL(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/api/apiBase.js"),
).href;

async function loadWithDesktopServer(serverUrl) {
  globalThis.window = { desktopAPI: { serverUrl } };
  try {
    return await import(`${apiBaseUrl}?server=${encodeURIComponent(serverUrl)}`);
  } finally {
    delete globalThis.window;
  }
}

test("desktop client uses /api under the server origin", async () => {
  const mod = await loadWithDesktopServer("http://192.168.137.1:5000/");
  assert.equal(mod.default, "http://192.168.137.1:5000/api");
  assert.equal(mod.REALTIME_URL, "ws://192.168.137.1:5000/ws");
});

test("desktop client does not double an existing /api suffix", async () => {
  const mod = await loadWithDesktopServer("http://192.168.137.1:5000/api");
  assert.equal(mod.default, "http://192.168.137.1:5000/api");
});
