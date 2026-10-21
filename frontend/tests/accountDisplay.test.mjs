import test from "node:test";
import assert from "node:assert/strict";

import {
  displayNameOf,
  initialsOf,
  roleLabelOf,
} from "../src/context/account.js";

// The header must show the REAL account: its registered name, its role, and
// initials when there is no photo. Nothing is hardcoded.

test("the name comes from the account the server returned", () => {
  const account = { fullName: "Juan Dela Cruz", firstName: "Juan", lastName: "Dela Cruz" };
  assert.equal(displayNameOf(account), "Juan Dela Cruz");
});

test("a name-only account (what /auth/me returns) still resolves", () => {
  const account = { fullName: "Maria Santos" };
  assert.equal(displayNameOf(account), "Maria Santos");
});

test("the composed name is used when there is no full name field", () => {
  const account = { firstName: "Juan", middleName: "Reyes", lastName: "Dela Cruz" };
  assert.equal(displayNameOf(account), "Juan Reyes Dela Cruz");
});

test("an unknown account has no name", () => {
  assert.equal(displayNameOf(null), "");
  assert.equal(displayNameOf({}), "");
});

test("the admin role is shown as a readable label", () => {
  assert.equal(roleLabelOf({ role: "admin" }), "HR Administrator");
  assert.equal(roleLabelOf({ role: "ADMIN" }), "HR Administrator");
});

test("a standard user role is shown as a readable label", () => {
  assert.equal(roleLabelOf({ role: "user" }), "Employee");
});

test("an unknown role is shown as-is rather than guessed", () => {
  assert.equal(roleLabelOf({ role: "superadmin" }), "superadmin");
});

test("no role means no role line - never a wrong label", () => {
  assert.equal(roleLabelOf({}), "");
  assert.equal(roleLabelOf(null), "");
});

test("the job title is used when the account has no role", () => {
  assert.equal(roleLabelOf({ position: "HR Officer III" }), "HR Officer III");
});

test("initials come from the first and the last name", () => {
  // "Juan Dela Cruz" -> first word + surname
  assert.equal(initialsOf("Juan Dela Cruz"), "JC");
  assert.equal(initialsOf("Maria Santos"), "MS");
  assert.equal(initialsOf("Cher"), "CH");
  assert.equal(initialsOf(""), "");
});
