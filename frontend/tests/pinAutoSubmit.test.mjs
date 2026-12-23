// Six-digit PIN auto-submit: PinInput reports a completed PIN, and the unlock
// screen sends it through the SAME locked verification path as the button.
// Source-level coverage (the repo has no DOM test runner).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.resolve(testDirectory, `../src/${name}`), "utf8");
const pin = read("components/auth/PinInput.jsx");
const pinCss = read("styles/components/SecurityPasscode.css");
const screen = read("components/auth/SecurityPasscodeScreen.jsx");
const unlockStart = screen.indexOf("function UnlockScreen");

test("PinInput accepts a completion callback and a first-box ref", () => {
  assert.match(pin, /onComplete/);
  assert.match(pin, /inputRef/);
  assert.match(pin, /if \(index === 0 && inputRef\) inputRef\.current = el/);
});

test("PIN boxes are text inputs, not six password fields in one form", () => {
  // Chrome's password manager flags >3 password fields per form as "multiple
  // forms"; the visual mask must come from CSS, not type=password.
  assert.match(pin, /type="text"/);
  assert.doesNotMatch(pin, /"password"/);
  assert.match(pin, /className=\{`pin-box\$\{visible \|\| flashIndex === index \? "" : " pin-box--masked"\}`\}/);
  assert.match(pinCss, /\.pin-box--masked \{\s*-webkit-text-security: disc;/);
});

test("PinInput reports completion only when all six boxes are filled", () => {
  assert.match(pin, /if \(next\.every\(Boolean\)\) onComplete\?\.\(joined\)/);
});

test("a complete six-digit paste reports completion", () => {
  assert.match(pin, /if \(pasted\.length === PIN_LENGTH\) onComplete\?\.\(pasted\)/);
});

test("existing focus advance, backspace and six-digit cap are kept", () => {
  assert.match(pin, /if \(index < PIN_LENGTH - 1\) \{\s*focusIndex\(index \+ 1\);/);
  assert.match(pin, /e\.key === "Backspace"/);
  assert.match(pin, /maxLength=\{1\}/);
  assert.match(pin, /slice\(0, PIN_LENGTH\)/);
});

test("only the PIN unlock input is wired to auto-submit", () => {
  const pinStart = screen.indexOf("<PinInput", unlockStart);
  const pinBlock = screen.slice(pinStart, screen.indexOf("/>", pinStart));
  assert.match(pinBlock, /onComplete=\{handlePinComplete\}/);
  assert.match(pinBlock, /inputRef=\{inputRef\}/);

  const ternary = screen.indexOf('passcodeType === "pin"', unlockStart);
  const alphaStart = screen.indexOf("<PasscodeField", ternary);
  const alphaBlock = screen.slice(alphaStart, screen.indexOf("/>", alphaStart));
  assert.doesNotMatch(alphaBlock, /onComplete/, "alphanumeric must stay manual");
});

test("auto-submit and the button share one locked verification path", () => {
  assert.match(screen, /createSubmitLock/);
  assert.match(screen, /if \(passcodeType === "pin"\) submitCode\(code\)/);
  assert.match(screen, /submitCode\(value\)/);
  assert.match(screen, /if \(locked \|\| !code \|\| !submitLock\.start\(\)\) return;/);
  assert.match(screen, /const result = await unlock\(code\)/);
  assert.doesNotMatch(screen, /verifySecurityPasscode\(/, "the screen must not call a second API");
});

test("a failed PIN clears the boxes and refocuses them after re-enable", () => {
  assert.match(screen, /if \(passcodeType === "pin"\) setValue\(""\)/);
  assert.match(screen, /refocusAfterAttemptRef\.current = true/);
  assert.match(screen, /if \(!checking && refocusAfterAttemptRef\.current\)/);
  assert.match(screen, /inputRef\.current\?\.focus\(\)/);
});

test("auto-submit respects disabled controls and shows the existing spinner", () => {
  assert.match(screen, /disabled=\{checking \|\| locked \|\| signingOut\}/);
  assert.match(screen, /disabled=\{checking \|\| !value \|\| locked \|\| signingOut\}/);
  assert.match(screen, /Unlocking\.\.\./);
  assert.match(screen, /submitLock\.finish\(\)/);
});
