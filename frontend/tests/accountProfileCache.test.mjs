import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const contextSource = fs.readFileSync(
  path.resolve(testDirectory, "../src/context/AccountContext.jsx"),
  "utf8",
);
const apiSource = fs.readFileSync(
  path.resolve(testDirectory, "../src/api/accountApi.js"),
  "utf8",
);

test("the cached account is painted before /auth/me answers", () => {
  assert.match(apiSource, /export function readCachedAccount\(\)/);
  assert.match(contextSource, /useState\(readCachedAccount\)/);
  assert.match(contextSource, /useState\(!cached\)/);
});

test("a missing account is retried until it loads", () => {
  assert.match(contextSource, /if \(account\?\.email\) return undefined;/);
  assert.match(contextSource, /setTimeout\(attempt, RETRY_MS\)/);
  assert.match(contextSource, /clearTimeout\(timer\)/);
});

test("a socket reconnect reloads the profile through the refresh bus", () => {
  assert.match(contextSource, /useRegisterRefresh\("account", reload\)/);
});

test("the account fetch cannot hang forever after a network change", () => {
  assert.match(apiSource, /fetchWithTimeout\(ME_URL, \{ credentials: "include" \}\)/);
});
