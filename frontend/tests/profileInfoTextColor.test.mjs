import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

test("profile info labels and values use the global black token", () => {
  assert.match(read("../src/styles/global.css"), /--text-black:\s*#000000/);
  const styles = read("../src/styles/components/InfoRow.css");
  assert.match(
    styles,
    /\.employee-profile \.info-label,\s*\.employee-profile \.info-value\s*\{[^}]*color:\s*var\(--text-black\)/,
  );
});
