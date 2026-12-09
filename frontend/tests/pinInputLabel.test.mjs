import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(
  path.resolve(testDirectory, "../src/components/auth/PinInput.jsx"),
  "utf8",
);

test("the PIN label targets the first digit box", () => {
  assert.match(source, /<label htmlFor=\{id\}>/);
  assert.match(source, /id=\{index === 0 \? id : undefined\}/);
});
