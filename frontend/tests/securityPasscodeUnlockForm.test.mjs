import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/components/SecurityPasscodeScreen.jsx"),
  "utf8",
);

test("the unlock screen does not nest a form inside the app", () => {
  assert.doesNotMatch(source, /<form className="security-passcode-unlock-form"/);
  assert.match(source, /<div\s+className="security-passcode-unlock-form"/);
  assert.match(source, /type="button" className="security-passcode-primary" onClick=\{handleSubmit\}/);
});

test("Enter still submits the unlock code without a form element", () => {
  assert.match(source, /event\.key === "Enter" && event\.target\.tagName === "INPUT"/);
  assert.match(source, /handleSubmit\(event\)/);
});
