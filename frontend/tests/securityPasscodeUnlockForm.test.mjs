import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/components/auth/SecurityPasscodeScreen.jsx"),
  "utf8",
);

test("the unlock screen owns a single, non-nested form", () => {
  // Password/PIN inputs must have a form owner or Chrome logs
  // "[DOM] Password field is not contained in a form" for every box.
  assert.match(
    source,
    /<form\s+className="security-passcode-unlock-form"\s+onSubmit=\{handleSubmit\}\s+noValidate\s*>/,
  );
  assert.match(source, /type="submit" className="security-passcode-primary"/);
  // The unlock form closes before "Forgot Passcode?" opens the recovery form,
  // so the two are siblings — nested forms are invalid HTML.
  assert.match(
    source,
    /<\/form>\s*<button\s+type="button"\s+className="security-passcode-link"/,
  );
});

test("the login password field has a form owner", () => {
  const login = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/pages/LoginPage.jsx"),
    "utf8",
  );
  assert.match(
    login,
    /<form\s+className="login-field"\s+style=\{\{ marginBottom: "8px" \}\}\s+onSubmit=\{\(e\) => e\.preventDefault\(\)\}/,
  );
});
