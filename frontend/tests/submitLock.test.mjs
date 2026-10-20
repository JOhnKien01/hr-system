import test from "node:test";
import assert from "node:assert/strict";

import { createSubmitLock } from "../src/utils/submitLock.js";

// The submit lock is what stops a rapid second click (or an Enter key) from
// starting a second request in the same tick.

test("the first caller may proceed", () => {
  const lock = createSubmitLock();
  assert.equal(lock.busy, false);
  assert.equal(lock.start(), true);
  assert.equal(lock.busy, true);
});

test("a second caller is rejected while a request is in flight", () => {
  const lock = createSubmitLock();
  lock.start();
  assert.equal(lock.start(), false);
  assert.equal(lock.start(), false);
});

test("finishing releases the lock so a retry is possible", () => {
  const lock = createSubmitLock();
  lock.start();
  lock.finish();
  assert.equal(lock.busy, false);
  assert.equal(lock.start(), true);
});

test("rapid clicks in the same tick produce exactly one request", () => {
  const lock = createSubmitLock();
  let requests = 0;
  // Ten "clicks" in one tick - only the first may start a request.
  for (let i = 0; i < 10; i++) {
    if (lock.start()) requests++;
  }
  assert.equal(requests, 1);
});

test("a failed request still releases the lock (the button cannot get stuck)", () => {
  const lock = createSubmitLock();
  lock.start();
  try {
    throw new Error("network down");
  } catch {
    lock.finish();
  }
  assert.equal(lock.busy, false);
  assert.equal(lock.start(), true);
});
