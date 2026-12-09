import test from "node:test";
import assert from "node:assert/strict";

import { fetchWithTimeout } from "../src/utils/fetchWithTimeout.js";

// The timeout is what stops a loading indicator from being stuck forever
// when the API never answers. The fetcher is an optional last argument, so
// a call site cannot get the arguments in the wrong order.

test("a normal response is returned untouched", async () => {
  const response = { status: 200, ok: true };
  const fetcher = async () => response;
  const result = await fetchWithTimeout("/api/auth/register", {}, fetcher, 1000);
  assert.equal(result, response);
});

test("the request carries an abort signal", async () => {
  let seen = null;
  const fetcher = async (_url, options) => { seen = options.signal; return { status: 200 }; };
  await fetchWithTimeout("/api/auth/register", { method: "POST" }, fetcher, 1000);
  assert.ok(seen, "expected an AbortSignal");
  assert.ok(seen instanceof AbortSignal);
  assert.equal(seen.aborted, false);
});

test("a hanging request is aborted and reported as a timeout", async () => {
  const fetcher = (_url, options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        reject(err);
      });
    });

  await assert.rejects(
    () => fetchWithTimeout("/api/auth/register", {}, fetcher, 30),
    (err) => {
      assert.equal(err.code, "TIMEOUT");
      assert.match(err.message, /too long/i);
      return true;
    }
  );
});

test("a normal network error is passed through unchanged", async () => {
  const boom = new Error("network down");
  const fetcher = async () => { throw boom; };
  await assert.rejects(() => fetchWithTimeout("/api/auth/register", {}, fetcher, 1000), (err) => {
    assert.equal(err, boom);
    assert.notEqual(err.code, "TIMEOUT");
    return true;
  });
});

test("a non-function fetcher is reported clearly, not as 'fetcher is not a function'", async () => {
  await assert.rejects(
    () => fetchWithTimeout("/api/auth/register", {}, "not-a-function", 1000),
    (err) => {
      assert.match(err.message, /fetcher must be a function/i);
      assert.doesNotMatch(err.message, /fetcher is not a function/i);
      return true;
    }
  );
});

test("the fetcher defaults to the app's own apiFetch", async () => {
  // No fetcher passed: the helper must fall back to apiFetch (a real
  // function), not to undefined.
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, options) => {
    seen.push({ url: String(url), options });
    return { status: 200, ok: true, json: async () => ({}) };
  };
  try {
    const response = await fetchWithTimeout("/api/auth/me", { credentials: "include" }, undefined, 1000);
    assert.equal(response.status, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, "/api/auth/me");
    assert.equal(seen[0].options.credentials, "include");
  } finally {
    globalThis.fetch = original;
  }
});
