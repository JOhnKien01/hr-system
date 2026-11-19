import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.resolve(testDirectory, `../src/${name}`), "utf8");
const component = read("components/AccountSecurity.jsx");
const api = read("api/accountApi.js");

const stepOneMarker = "STEP 1: EMAIL OTP VERIFICATION";
const stepTwoMarker = "STEP 2: SET NEW PASSWORD";
const otpStep = component.slice(
  component.indexOf(stepOneMarker),
  component.indexOf(stepTwoMarker)
);
const passwordStep = component.slice(component.indexOf(stepTwoMarker));

test("step 1 renders only the OTP interface, never the password fields", () => {
  assert.match(otpStep, /StepIndicator step=\{1\}/);
  assert.match(otpStep, /profile-masked-email/);
  assert.match(otpStep, /<OtpBoxes/);
  assert.match(otpStep, /onSubmit=\{handleVerifyOtp\}/);
  assert.match(otpStep, /Verify &amp; Continue/);
  assert.match(otpStep, /Resend code/);
  assert.doesNotMatch(otpStep, /id="changeNewPassword"/);
  assert.doesNotMatch(otpStep, /id="changeConfirmPassword"/);
});

test("step 2 replaces the OTP interface with the password form", () => {
  assert.match(passwordStep, /StepIndicator step=\{2\}/);
  assert.match(passwordStep, /id="changeNewPassword"/);
  assert.match(passwordStep, /id="changeConfirmPassword"/);
  assert.match(passwordStep, /profile-password-strength/);
  assert.match(passwordStep, /profile-password-requirements/);
  assert.match(passwordStep, /Update Password/);
  assert.match(passwordStep, /onClick=\{handleBackToOtp\}/);
  assert.doesNotMatch(passwordStep, /<OtpBoxes/);
  assert.doesNotMatch(passwordStep, /onSubmit=\{handleVerifyOtp\}/);
});

test("the password step is gated by a server-issued single-use token", () => {
  assert.match(component, /changePasswordStep === "credentials"/);
  assert.match(component, /changePasswordStep === "otp"/);
  assert.match(component, /await verifyPasswordChangeOtp\(\{ otp: changePasswordOtp \}\)/);
  assert.match(component, /verified\?\.authToken/);
  assert.match(component, /passwordAuthTokenRef\.current = verified\.authToken/);
  assert.match(component, /setChangePasswordStep\("newPassword"\)/);
  assert.match(component, /await changePassword\(\{[\s\S]*?authToken: passwordAuthTokenRef\.current[\s\S]*?\}\)/);
  assert.doesNotMatch(component, /await changePassword\(\{[\s\S]*?otp:/);
  assert.doesNotMatch(component, /display:\s*none|visibility:\s*hidden/);
  assert.doesNotMatch(component, /verifyPasscode|changePasscode\(|securityPasscode|passcodeType/);
});

test("the OTP boxes are six numeric inputs with paste and backspace handling", () => {
  const boxes = component.slice(component.indexOf("function OtpBoxes"), component.indexOf("export default function"));
  assert.match(boxes, /length: OTP_LENGTH|OTP_LENGTH = 6/);
  assert.match(boxes, /maxLength=\{1\}/);
  assert.match(boxes, /inputMode="numeric"/);
  assert.match(boxes, /onPaste=\{handlePaste\}/);
  assert.match(boxes, /event\.key === "Backspace"/);
  assert.match(boxes, /focusBox\(index \+ 1\)/);
});

test("the API client posts all three steps with the session cookie", () => {
  assert.match(api, /\/account\/request-password-otp/);
  assert.match(api, /\/account\/verify-password-otp/);
  assert.match(api, /body: JSON\.stringify\(\{ currentPassword \}\)/);
  assert.match(api, /body: JSON\.stringify\(\{ otp \}\)/);
  assert.match(api, /body: JSON\.stringify\(\{ currentPassword, authToken, newPassword \}\)/);
  assert.doesNotMatch(api, /body: JSON\.stringify\(\{ currentPassword, otp, newPassword \}\)/);
  assert.equal((api.match(/credentials: "include"/g) || []).length >= 3, true);
});
