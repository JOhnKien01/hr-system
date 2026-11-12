// The password policy is shared by the Register page and the Set New Password
// page (reset link). These checks pin the five rules the backend enforces in
// backend/middleware/auth.js (PASSWORD_PATTERN), so neither screen can drift.
import test from "node:test";
import assert from "node:assert/strict";

import {
  PASSWORD_RULES,
  PASSWORD_REQUIREMENTS_MESSAGE,
  isPasswordValid,
  passwordRequirements,
  passwordScore,
  passwordStrength,
  passwordStrengthPercent,
} from "../src/utils/passwordRules.js";

test("every rule passes for a policy-compliant password", () => {
  assert.equal(isPasswordValid("N3w!Str0ngPass"), true);
  assert.deepEqual(passwordRequirements("N3w!Str0ngPass"), {
    length: true,
    uppercase: true,
    lowercase: true,
    number: true,
    special: true,
  });
});

test("each rule rejects exactly what it targets", () => {
  assert.equal(isPasswordValid("Ab1!abc"), false); // 7 characters
  assert.equal(isPasswordValid("ab1!abcd"), false); // no uppercase
  assert.equal(isPasswordValid("AB1!ABCD"), false); // no lowercase
  assert.equal(isPasswordValid("Abc!abcd"), false); // no number
  assert.equal(isPasswordValid("Abc1abcd"), false); // no special character
});

test("only the documented special characters are accepted", () => {
  assert.equal(isPasswordValid("Abc1abc@"), true);
  assert.equal(isPasswordValid("Abc1abc!"), true);
  assert.equal(isPasswordValid("Abc1abc-"), false);
  assert.equal(isPasswordValid("Abc1abc."), false);
});

test("strength labels and percentage follow the rule count", () => {
  assert.equal(passwordScore(""), 0);
  assert.equal(passwordStrength(""), "");
  assert.equal(passwordStrengthPercent(""), 0);

  assert.equal(passwordStrength("abc"), "Weak");
  assert.equal(passwordStrength("Abc1"), "Medium");
  assert.equal(passwordStrength("Abc1abc!"), "Strong");
  assert.equal(passwordStrengthPercent("Abc1abc!"), 100);
});

test("the shared rule list is the five backend rules", () => {
  assert.deepEqual(
    PASSWORD_RULES.map((rule) => rule.key),
    ["length", "uppercase", "lowercase", "number", "special"],
  );
  assert.equal(PASSWORD_REQUIREMENTS_MESSAGE, "Please meet all password requirements.");
});
