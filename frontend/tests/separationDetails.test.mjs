import test from "node:test";
import assert from "node:assert/strict";

import { buildSeparationDetails } from "../src/utils/separationDetails.js";

test("no saved details means the section is not rendered", () => {
  assert.equal(buildSeparationDetails(null).show, false);
  assert.equal(buildSeparationDetails(undefined).show, false);
  assert.equal(
    buildSeparationDetails({
      separation_date: "",
      separation_reason: "",
    }).show,
    false,
  );
});

test("saved details are carried through to the display model", () => {
  const display = buildSeparationDetails({
    separation_date: "2026-07-01",
    separation_reason: "Optional Retirement",
  });

  assert.equal(display.show, true);
  assert.equal(display.date, "2026-07-01");
  assert.equal(display.reason, "Optional Retirement");
});

test("fields that were never filled in stay empty instead of being invented", () => {
  const display = buildSeparationDetails({
    separation_date: null,
    separation_reason: "Optional Retirement",
  });

  assert.equal(display.show, true);
  assert.equal(display.date, "");
  assert.equal(display.reason, "Optional Retirement");
});
