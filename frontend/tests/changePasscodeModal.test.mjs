import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.resolve(testDirectory, `../src/${name}`), "utf8");
const page = read("pages/SettingsSecurity.jsx");
const modal = read("components/auth/ChangePasscodeModal.jsx");
const modalCss = read("styles/components/SecurityPasscode.css");

const cssRule = (selector) => {
  const start = modalCss.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `missing CSS rule: ${selector}`);
  const end = modalCss.indexOf("\n}", start);
  assert.notEqual(end, -1, `unterminated CSS rule: ${selector}`);
  return modalCss.slice(start, end);
};

const stepBlock = (name) => {
  const start = modal.indexOf(`{step === "${name}" && (`);
  assert.notEqual(start, -1, `missing ${name} step`);
  const end = modal.indexOf("\n        )}", start);
  assert.notEqual(end, -1, `unterminated ${name} step`);
  return modal.slice(start, end);
};

test("the PIN row stays inside the modal: anchored icons and shrinkable boxes", () => {
  assert.match(cssRule(".confirm-modal.change-passcode-modal"), /box-sizing: border-box/);
  assert.match(cssRule(".confirm-modal.change-passcode-modal"), /min-width: 0/);
  assert.match(cssRule(".change-passcode-modal .pin-input-group"), /position: relative/);
  assert.match(cssRule(".change-passcode-modal .pin-input-group .security-passcode-input-icon"), /display: none/);
  assert.match(cssRule(".change-passcode-modal .pin-boxes"), /min-width: 0/);
  assert.match(cssRule(".change-passcode-modal .pin-boxes"), /gap: clamp\(/);
  assert.match(cssRule(".change-passcode-modal .pin-box"), /min-width: 0/);
  assert.match(cssRule(".change-passcode-modal .pin-box"), /max-width: 44px/);
  assert.match(cssRule(".change-passcode-modal .pin-input-group .security-passcode-toggle"), /position: relative/);
  assert.match(cssRule(".change-passcode-modal .confirm-message"), /overflow-wrap: break-word/);
});

test("the settings page has one passcode action and no independent lock-type control", () => {
  assert.doesNotMatch(page, /Save Lock Type/);
  assert.doesNotMatch(page, /name="passcode-type"/);
  assert.doesNotMatch(page, /passcodeTypeDraft|handleSavePasscodeType|savePasscodeType/);
  assert.match(page, /Active lock type/);
  assert.match(page, /Change Application Lock Passcode/);
  assert.match(page, /<ChangePasscodeModal/);
});

test("step one offers both lock types and marks which one is active", () => {
  const typeStep = stepBlock("type");
  assert.match(modal, /\{ value: "pin"/);
  assert.match(modal, /\{ value: "alphanumeric"/);
  assert.match(typeStep, /passcodeType === option\.value/);
  assert.match(typeStep, /Currently active/);
  assert.match(typeStep, /setStep\("verify"\)/);
});

test("verification is its own step; new fields do not exist until it succeeds", () => {
  const verifyStep = stepBlock("verify");
  const newStep = stepBlock("new");
  assert.match(verifyStep, /id: "change-passcode-current"/);
  assert.doesNotMatch(verifyStep, /change-passcode-new|change-passcode-confirm/);
  assert.match(verifyStep, /handleVerify/);
  assert.match(newStep, /id: "change-passcode-new"/);
  assert.match(newStep, /id: "change-passcode-confirm"/);
  assert.doesNotMatch(newStep, /change-passcode-current/);
  assert.match(newStep, /handleSave/);
});

test("the current passcode is verified with the existing endpoint and errors inline", () => {
  assert.match(modal, /verifyPasscode\(current\)/);
  assert.doesNotMatch(modal, /changePasscode\(current\)/);
  assert.match(verifyBlockError(), /Incorrect \$\{labelFor\(passcodeType\)\}/);
  assert.match(stepBlock("verify"), /errorText: error/);
  assert.match(modal, /verifiedPasscodeRef\.current = current;\s*setCurrent\(""\);\s*setStep\("new"\)/);
});

function verifyBlockError() {
  const handler = modal.match(/const handleVerify = async \(event\) => \{([\s\S]*?)\n  \};/)[1];
  const failure = handler.match(/if \(!result\.ok\) \{([\s\S]*?)\n    \}/)[1];
  return failure;
}

test("the verified value is not kept in React state and is dropped on back and cancel", () => {
  const back = modal.match(/const goBack = \(\) => \{([\s\S]*?)\n  \};/)[1];
  assert.match(back, /setStep\("verify"\)/);
  assert.match(back, /verifiedPasscodeRef\.current = ""/);
  assert.doesNotMatch(back, /setSelectedType/); // Back keeps the chosen type

  const clear = modal.match(/const clearValues = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[\]\);/)[1];
  assert.match(clear, /setCurrent\(""\)/);
  assert.match(clear, /verifiedPasscodeRef\.current = ""/);
});

test("the current field uses the saved type while new and confirm use the chosen type", () => {
  assert.match(stepBlock("verify"), /type: passcodeType,\s*inputRef: currentInputRef/);
  assert.match(stepBlock("new"), /id: "change-passcode-new"[\s\S]*?type: selectedType/);
  assert.match(stepBlock("new"), /id: "change-passcode-confirm"[\s\S]*?type: selectedType/);
  assert.match(modal, /securityPasscodeChecks\(next, selectedType\)/);
  assert.match(modal, /validateSecurityPasscodeConfirmation\(next, confirm, selectedType\)/);
});

test("saving persists type and hash together, then shows a success confirmation", () => {
  assert.match(modal, /changePasscode\(currentPasscode, next, selectedType\)/);
  assert.match(modal, /setStep\("success"\)/);
  assert.match(stepBlock("success"), /Application lock passcode changed/);
  assert.match(stepBlock("success"), /is active\./);
  assert.doesNotMatch(modal, /savePasscodeType|setPasscodeTypeLocal/);
  assert.doesNotMatch(page, /savePasscodeType|setPasscodeTypeLocal/);
});
