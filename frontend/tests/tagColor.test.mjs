import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_TAG_COLOR,
  TAG_COLOR_PRESETS,
  normalizeHexColor,
  parseTagColorInput,
  tagNamesEqual,
} from "../src/utils/tagColor.js";

test("tag color presets include eight unique colors and a default", () => {
  assert.equal(TAG_COLOR_PRESETS.length, 8);
  assert.equal(new Set(TAG_COLOR_PRESETS.map((p) => p.value)).size, 8);
  assert.equal(DEFAULT_TAG_COLOR, TAG_COLOR_PRESETS[0].value);
  for (const preset of TAG_COLOR_PRESETS) {
    assert.match(preset.value, /^#[0-9A-F]{6}$/);
  }
});

test("HEX colors normalize to uppercase #RRGGBB", () => {
  assert.equal(normalizeHexColor("#123abc"), "#123ABC");
  assert.equal(normalizeHexColor("  #abc  "), "#AABBCC");
  assert.equal(normalizeHexColor("red"), "");
  assert.equal(normalizeHexColor("#12345"), "");
  assert.equal(normalizeHexColor("123456"), "");
});

test("color input accepts HEX and rgb()/rgba() text", () => {
  assert.equal(parseTagColorInput("#123abc"), "#123ABC");
  assert.equal(parseTagColorInput("rgb(59, 130, 246)"), "#3B82F6");
  assert.equal(parseTagColorInput("rgba(16, 185, 129, 0.5)"), "#10B981");
  assert.equal(parseTagColorInput("rgb(300, 0, 0)"), "");
  assert.equal(parseTagColorInput("rgb(-1, 0, 0)"), "");
  assert.equal(parseTagColorInput("not a color"), "");
  assert.equal(parseTagColorInput(""), "");
});

test("tag names compare without case or outer spaces", () => {
  assert.equal(tagNamesEqual("For promotion", " for PROMOTION "), true);
  assert.equal(tagNamesEqual("For promotion", "For promotion 2"), false);
});
