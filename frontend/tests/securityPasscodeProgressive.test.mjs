// The unlock screen shows server-provided remaining attempts and a distinct
// disabled countdown while the account is locked. These source tests pin the
// wiring between the API layer, the context and the screen (no browser needed).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SECURITY_PASSCODE_MAX_ATTEMPTS } from "../src/utils/securityPasscode.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.resolve(testDirectory, `../src/${name}`), "utf8");
const api = read("api/securityPasscodeApi.js");
const context = read("context/SecurityPasscodeContext.jsx");
const screen = read("components/auth/SecurityPasscodeScreen.jsx");
const css = read("styles/components/SecurityPasscode.css");

test("the client mirrors the five-attempt server policy", () => {
  assert.equal(SECURITY_PASSCODE_MAX_ATTEMPTS, 5);
});

test("the API layer carries the server's attempt fields on lock and failure", () => {
  assert.match(api, /remainingAttempts: Number\.isFinite\(Number\(error\.data\?\.remainingAttempts\)\)/);
  assert.match(api, /lockLevel: Number\(error\.data\?\.lockLevel\) \|\| 0/);
  assert.match(api, /lockoutDurationSeconds: Number\(error\.data\?\.lockoutDurationSeconds\) \|\| 0/);
  assert.match(api, /if \(response\.ok\) return \{ ok: true, \.\.\.\(await response\.json\(\)\.catch/);
});

test("the context stores and exposes the attempt state", () => {
  assert.match(context, /SECURITY_PASSCODE_MAX_ATTEMPTS/);
  assert.match(context, /const \[failedAttempts, setFailedAttempts\]/);
  assert.match(context, /const \[remainingAttempts, setRemainingAttempts\]/);
  assert.match(context, /applyAttemptState\(result\)/);
  assert.match(context, /setRemainingAttempts\(SECURITY_PASSCODE_MAX_ATTEMPTS\)/);
  assert.match(context, /failedAttempts,\n    remainingAttempts,/);
});

test("the unlock screen disables input while locked and shows remaining attempts", () => {
  assert.match(screen, /disabled=\{checking \|\| locked \|\| signingOut\}/);
  assert.match(screen, /disabled=\{checking \|\| !value \|\| locked \|\| signingOut\}/);
  assert.match(screen, /Account temporarily locked\. Try again in/);
  assert.match(screen, /remainingAttempts < SECURITY_PASSCODE_MAX_ATTEMPTS/);
  assert.match(screen, /remaining before a temporary lockout/);
});

test("the attempt hint has a style rule", () => {
  assert.match(css, /\.security-passcode-attempts-hint \{/);
});

test("the unlock screen shows a PIN error once", () => {
  const start = screen.indexOf('id="unlock-security-passcode"');
  assert.notEqual(start, -1, "missing unlock PIN field");
  const block = screen.slice(start, screen.indexOf("security-passcode-primary", start));
  assert.doesNotMatch(block, /error=\{error\}/, "the shared alert already renders the error");
  assert.match(screen, /\{feedback\}/);
});

test("a genuine 429 is returned as a separate rate-limit result, not a passcode failure", () => {
  assert.match(api, /if \(response\.status === 429\) \{/);
  assert.match(api, /return \{ ok: false, rateLimited: true, message: error\.message \};/);
  assert.match(context, /if \(!result\.rateLimited\) applyAttemptState\(result\)/);
  assert.match(screen, /setRateLimited\(Boolean\(result\.rateLimited\)\)/);
  assert.match(screen, /security-passcode-alert-rate/);
  assert.match(css, /\.security-passcode-alert-rate \{/);
});

test("no layer calls a rate-limit response a lockout", () => {
  const sources = [api, context, screen, css];
  for (const source of sources) {
    assert.doesNotMatch(source, /request limit, not a lockout/);
  }
});

test("PIN and Alphanumeric share the same attempt hint and lockout banner", () => {
  const field = screen.indexOf('id="unlock-security-passcode"');
  const button = screen.indexOf("security-passcode-primary", field);
  const feedback = screen.indexOf("{feedback}", button);
  const hint = screen.indexOf("security-passcode-attempts-hint", feedback);
  assert.ok(field > 0 && button > field && feedback > button && hint > feedback,
    "feedback must be rendered after the type ternary, not inside it");
});
