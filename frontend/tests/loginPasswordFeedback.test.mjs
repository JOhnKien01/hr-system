import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = (relativePath) =>
  fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), relativePath), "utf8");

const page = source("../src/pages/LoginPage.jsx");
const css = source("../src/styles/pages/login.css");
const notice = source("../src/components/account/AccountStatusNotice.jsx");

test("a 401 produces one inline password error, not a popup or second banner", () => {
  assert.match(page, /\} else if \(err\.status === 401\) \{\s*\/\/ Wrong credentials: one animated field error, no popup or toast\.\s*setPasswordFailure\(\{ message: err\.message \}\);\s*setPasswordShaking\(true\);/);
  assert.doesNotMatch(page, /setAuthNotice/);
  assert.doesNotMatch(page, /login-auth-notice/);
  assert.doesNotMatch(page, /title: "Sign-in failed"/);
});

test("empty or invalid fields get field-specific messages from one helper", () => {
  assert.match(page, /if \(!address\) \{\s*setEmailError\("Enter your email address\."\);/);
  assert.match(page, /else if \(!EMAIL_PATTERN\.test\(address\)\) \{\s*setEmailError\("Enter a valid email address\."\);/);
  assert.match(page, /if \(!password\.trim\(\)\) \{\s*setPasswordFailure\(\{ message: "Enter your password\." \}\);/);
  assert.match(page, /const fieldError = \(message\) =>/);
  assert.match(page, /\{fieldError\(emailError\)\}/);
  assert.match(page, /\{fieldError\(passwordFailure\?\.message\)\}/);
  assert.doesNotMatch(page, /Enter your email address and password to continue\./);
});

test("editing either field clears its own error without clearing the password", () => {
  assert.match(page, /setEmail\(e\.target\.value\);\s*setEmailError\(""\);/);
  assert.match(page, /setPassword\(e\.target\.value\);\s*setPasswordFailure\(null\);\s*setPasswordShaking\(false\);/);
  // Clearing the password belongs to the account-switch helpers only, never
  // to the password box itself.
  const passwordHandler = page.slice(
    page.indexOf("setPassword(e.target.value);"),
    page.indexOf("onKeyDown={handleKeyDown}"),
  );
  assert.doesNotMatch(passwordHandler, /setPassword\(""\)/);
  assert.match(page, /selectRecentAccount[\s\S]*?setPassword\(""\)/);
  assert.match(page, /window\.clearTimeout\(shakeTimer\);/);
});

test("the shake timer re-runs on a repeat attempt via a fresh error object", () => {
  assert.match(page, /const shakeTimer = window\.setTimeout\(\(\) => setPasswordShaking\(false\), 400\);/);
  assert.match(page, /\}, \[passwordFailure\]\);/);
  assert.match(page, /The password error is an object \(not a string\)/);
});

test("other failures use separate channels: toast, dedicated alert, or URL banner", () => {
  assert.match(page, /showError\(err\.message, \{ key: "login" \}\);/);
  assert.match(page, /err\.status === 403 \|\| err\.code === "ACCOUNT_DISABLED"/);
  assert.match(page, /setStatus\(\{ tone: TONE\.error, title: "Account unavailable", message: err\.message \}\);/);
  assert.match(page, /\{backendDown && \(/);
  assert.match(notice, /account-notice-\$\{tone\}/);
  // The shared popup no longer accepts a login-only className hook.
  assert.doesNotMatch(notice, /className = ""/);
});

test("the inline error has an icon and sits below each input", () => {
  assert.match(page, /<AlertCircle size=\{14\} aria-hidden="true" \/>/);
  assert.match(page, /className="login-error login-error-inline" role="alert"/);
  const passwordStart = page.indexOf("{/* Password field */}");
  const optionsStart = page.indexOf("{/* Options row */}");
  const field = page.slice(passwordStart, optionsStart);
  assert.ok(field.indexOf("fieldError(passwordFailure?.message)") > field.indexOf("login-input-invalid"));
});

test("motion is subtle, timed, and disabled under prefers-reduced-motion", () => {
  assert.match(css, /border-color 0\.15s ease/);
  assert.match(css, /login-password-shake 400ms cubic-bezier/);
  assert.match(css, /translateX\(-6px\)/);
  assert.match(css, /translateX\(6px\)/);
  assert.match(css, /login-error-fade-in 200ms ease-out/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /login-auth-notice-in/);
});

test("a second submit cannot start while login is in flight", () => {
  assert.match(page, /if \(loginInFlight\.current \|\| busy \|\| cooldownActive\) return;/);
  assert.match(page, /loginInFlight\.current = true;/);
  assert.match(page, /loginInFlight\.current = false;/);
  assert.match(page, /disabled=\{busy \|\| cooldownActive\}/);
});
