import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (relative) =>
  fs.readFileSync(path.join(here, "..", "src", relative), "utf8");

test("the login API only sends takeOver when the user asked for it", () => {
  const api = src("api/authApi.js");

  assert.match(
    api,
    /if \(takeOver\) payload\.takeOver = true;/,
    "a normal sign-in must not claim the flag",
  );
  assert.match(api, /export async function login\(\{ email, password, rememberMe = false, takeOver = false \}\)/);
});

test("the login page offers the recovery action only on ALREADY_LOGGED_IN", () => {
  const page = src("pages/LoginPage.jsx");

  assert.match(
    page,
    /err\.status === 409 && err\.code === 'ALREADY_LOGGED_IN'[\s\S]*?sessionConflict: true,/,
    "the 409 response must mark the conflict for the notice",
  );
  assert.match(
    page,
    /status\.sessionConflict[\s\S]*?onClick: \(\) => submitLogin\(\{ takeOver: true \}\)/,
    "the notice action re-submits the login with takeOver",
  );
  assert.match(
    page,
    /Sign out other device & sign in/,
    "the action says what it does",
  );
});

test("the Google callback's already_logged_in banner offers the same recovery", () => {
  const page = src("pages/LoginPage.jsx");
  const api = src("api/authApi.js");

  assert.match(
    api,
    /if \(takeOver\) params\.set\("take_over", "1"\);/,
    "the authorization request only carries the flag when asked",
  );
  assert.match(
    page,
    /setGoogleStatus\(\{ \.\.\.\(messages\[code\] \|\| messages\.failed\), code \}\);/,
    "the banner keeps the callback code",
  );
  assert.match(
    page,
    /googleStatus\.code === "already_logged_in"[\s\S]*?handleGoogleSignIn\(\{ takeOver: true \}\)/,
    "the action restarts Google sign-in with the flag",
  );
  assert.match(page, /Sign out other device & sign in with Google/);
});

test("the takeover is a word link in the notice, not a button", () => {
  const page = src("pages/LoginPage.jsx");
  const notice = src("components/account/AccountStatusNotice.jsx");

  assert.match(notice, /inlineAction = null/, "the notice accepts one inline action");
  assert.match(
    notice,
    /className="account-notice-inline-link"[\s\S]*?inlineAction\.onClick/,
    "it renders as an inline link",
  );
  assert.match(
    page,
    /inlineAction=\{\s*status\.sessionConflict/,
    "the password conflict uses the inline action",
  );
  assert.match(
    page,
    /inlineAction=\{\s*googleStatus\.code === "already_logged_in"/,
    "the Google conflict uses the inline action",
  );
});

test("the recovery action re-sends the same credentials", () => {
  const page = src("pages/LoginPage.jsx");

  assert.match(page, /await login\(\{ email, password, rememberMe, takeOver \}\);/);
  assert.match(page, /const handleLogin = \(\) => submitLogin\(\);/);
});
