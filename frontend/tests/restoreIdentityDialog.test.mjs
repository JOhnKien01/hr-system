import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const dialog = read("components/archive/ArchiveConfirmDialog.jsx");
const css = read("styles/components/ArchiveConfirmDialog.css");
const pages = ["pages/Archive.jsx", "pages/TrashBin.jsx"].map(read);

test("restore dialogs gate the action with the configured Application Lock", () => {
  assert.match(dialog, /requireIdentity = false/);
  assert.match(dialog, /passcodeType === "pin"/);
  assert.match(dialog, /<PinInput/);
  assert.match(dialog, /<SecurityPasscodeField/);
  assert.match(dialog, /verifyPasscode\(credential\)/);
  assert.match(dialog, /if \(!verified\.ok\)/);
  assert.match(css, /\.archive-identity-field/);
});

test("every restore call site opts into identity instead of a typed word", () => {
  for (const page of pages) {
    assert.match(page, /requireIdentity/);
    assert.doesNotMatch(page, /confirmWord="restore"/);
  }
});

test("non-restore confirmations keep the type-to-confirm gate", () => {
  assert.match(dialog, /confirmWord\.toLowerCase\(\)/);
  assert.match(dialog, /Word does not match/);
  // Archive still uses the word gate for its move-to-Trash confirmation.
  assert.match(pages[0], /confirmWord="trash"/);
});
