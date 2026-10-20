import test from "node:test";
import assert from "node:assert/strict";

import { fetchWithTimeout } from "../src/utils/fetchWithTimeout.js";

// The timeout is what stops a loading indicator from being stuck forever
// when the API never answers.

test("a normal response is returned untouched", async () => {
  const response = { status: 200, ok: true };
  const fetcher = async () => response;
  const result = await fetchWithTimeout(fetcher, "/api/auth/register", {}, 1000);
  assert.equal(result, response);
});

test("the request carries an abort signal", async () => {
  let seen = null;
  const fetcher = async (_url, options) => { seen = options.signal; return { status: 200 }; };
  await fetchWithTimeout(fetcher, "/api/auth/register", { method: "POST" }, 1000);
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
    () => fetchWithTimeout(fetcher, "/api/auth/register", {}, 30),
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
  await assert.rejects(() => fetchWithTimeout(fetcher, "/api/auth/register", {}, 1000), (err) => {
    assert.equal(err, boom);
    assert.notEqual(err.code, "TIMEOUT");
    return true;
  });
});
