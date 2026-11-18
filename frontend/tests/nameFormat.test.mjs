import test from "node:test";
import assert from "node:assert/strict";
import {
  isNameField,
  toUpperName,
  upperNameValue,
  upperNameFields,
} from "../src/utils/nameFormat.js";

test("toUpperName uppercases and keeps name punctuation", () => {
  assert.equal(toUpperName("juan dela cruz"), "JUAN DELA CRUZ");
  assert.equal(toUpperName("maría José"), "MARÍA JOSÉ");
  assert.equal(toUpperName("d'costa-vargas jr."), "D'COSTA-VARGAS JR.");
  assert.equal(toUpperName(null), "");
  assert.equal(toUpperName(undefined), "");
});

test("upperNameValue only transforms name fields", () => {
  assert.equal(upperNameValue("last_name", "dela cruz"), "DELA CRUZ");
  assert.equal(upperNameValue("firstName", "juan"), "JUAN");
  assert.equal(upperNameValue("email", "Juan@Example.com"), "Juan@Example.com");
  assert.equal(upperNameValue("position", "clerk ii"), "clerk ii");
  assert.equal(isNameField("middle_name"), true);
  assert.equal(isNameField("address"), false);
});

test("upperNameFields formats names in a restored draft", () => {
  const draft = upperNameFields({
    first_name: "juan",
    last_name: "cruz",
    email: "juan@example.com",
  });
  assert.deepEqual(draft, {
    first_name: "JUAN",
    last_name: "CRUZ",
    email: "juan@example.com",
  });
});
