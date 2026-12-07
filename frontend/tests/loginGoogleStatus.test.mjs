import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = (relativePath) =>
  fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), relativePath), "utf8");

const page = source("../src/pages/LoginPage.jsx");

test("a failed Google availability check retries instead of reporting 'not configured'", () => {
  // The API being briefly down (nodemon restart, deploy) must not stick the
  // "Google sign-in unavailable" banner onto the login page.
  assert.doesNotMatch(page, /\}\)\s*\.finally\(\(\) => \{\s*if \(active\) setGoogleChecked\(true\);/);
  assert.match(page, /\.catch\(\(\) => \{\s*if \(active\) retry = window\.setTimeout\(check, 2000\);\s*\}\);/);
  assert.match(page, /setGoogleEnabled\(Boolean\(res\?\.enabled\)\);\s*setGoogleChecked\(true\);/);
});
