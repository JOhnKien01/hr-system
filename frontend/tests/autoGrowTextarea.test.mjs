import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const component = read("../src/components/ui/AutoGrowTextarea.jsx");

test("the shared textarea resets its height before measuring scrollHeight", () => {
  assert.match(component, /el\.style\.height\s*=\s*["']auto["']/);
  assert.match(component, /el\.scrollHeight/);
  assert.match(component, /useEffect\(\(\) => \{\s*resize\(\);/);
});

test("the shared textarea caps growth and scrolls internally past the cap", () => {
  assert.match(component, /maxHeight = \d+/);
  assert.match(component, /Math\.min\(height, max\)/);
  assert.match(component, /style\.overflowY\s*=\s*[^;]*"auto"/);
});

test("the shared textarea disables manual resize and wraps long text", () => {
  const styles = read("../src/styles/components/AutoGrowTextarea.css");
  assert.match(component, /AutoGrowTextarea\.css/);
  assert.match(component, /resize: "none"/);
  for (const property of [
    "resize: none",
    "white-space: pre-wrap",
    "overflow-wrap: anywhere",
    "word-break: normal",
    "box-sizing: border-box",
  ]) {
    assert.ok(styles.includes(property), `${property} is set`);
  }
});

test("the editable-row textarea uses the same wrapping rules", () => {
  const editor = read("../src/styles/components/EditableRow.css");
  const block = editor.match(/\.editable-row-editor textarea\s*\{([^}]*)\}/)[1];
  assert.match(block, /overflow-wrap:\s*anywhere/);
  assert.match(block, /word-break:\s*normal/);
});
