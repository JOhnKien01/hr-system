import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/components/", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");

const dialogs = [
  "auth/SecurityPasscodeConfirmDialog.jsx",
  "archive/TrashCleanupDialog.jsx",
].map((name) => read(name));

const historyCleanup = read("archive/HistoryCleanupDialog.jsx");

test("permanent-delete dialogs ask for the configured PIN or passcode", () => {
  for (const source of dialogs) {
    assert.match(source, /passcodeType === "pin"/);
    assert.match(source, /<PinInput/);
    assert.match(source, /<SecurityPasscodeField/);
    assert.match(source, /credentialLabel/);
    assert.match(source, /verifyPasscode\(passcode\)/);
    assert.doesNotMatch(source, /"Enter your Security Passcode\."/);
    assert.doesNotMatch(source, /"Incorrect Security Passcode\."/);
  }
});

test("permanent-delete dialogs keep the destructive warning", () => {
  for (const source of [...dialogs, historyCleanup]) {
    assert.match(
      source,
      /WARNING: This is a destructive operation\. Data cannot be recovered\./,
    );
  }
});

test("history cleanup delegates security to a separate modal", () => {
  assert.match(historyCleanup, /SecurityPasscodeConfirmDialog/);
  assert.doesNotMatch(historyCleanup, /CONFIRM_WORD/);
  assert.doesNotMatch(historyCleanup, /verifyPasscode\(passcode\)/);
});
