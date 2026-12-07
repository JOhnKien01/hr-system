import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const table = read("../src/components/contracts/ContractofServiceTable.jsx");
const profile = read("../src/pages/ContractServiceProfile.jsx");
const header = read("../src/components/contracts/ContractServiceProfileHeader.jsx");

test("COS table passes the originating section to the profile", () => {
  assert.match(table, /useLocation/);
  assert.match(table, /const returnTo = isTrash[\s\S]{0,140}"\/trash-bin"[\s\S]{0,60}"\/archive"/);
  assert.match(table, /state:\s*\{[\s\S]*?returnTo/);
});

test("COS profile picks returnTo from state, then ?from=, with a safe fallback", () => {
  assert.match(profile, /useLocation/);
  assert.match(profile, /location\.state\?\.returnTo/);
  assert.match(profile, /from=archive|"archive"/);
  assert.match(profile, /\/contract-of-service/);
  assert.doesNotMatch(profile, /onBack=\{\(\) => navigate\("\/contract-of-service"\)\}/);
});

test("COS profile back label follows the originating section", () => {
  assert.match(header, /backLabel/);
  assert.match(header, /\{backLabel\}/);
  assert.match(profile, /backLabel=/);
});

test("COS list pages send their state and restore it on return", () => {
  for (const file of [
    "../src/pages/ContractofService.jsx",
    "../src/pages/Archive.jsx",
    "../src/pages/TrashBin.jsx",
  ]) {
    const source = read(file);
    assert.match(source, /useLocation/, `${file} reads location`);
    assert.match(source, /location\.state\?\.listState/, `${file} restores list state`);
    assert.match(source, /listState=\{\{/, `${file} sends list state`);
  }
});

test("COS profile sends list state under the key the list pages read", () => {
  // List pages restore with location.state?.listState, so Back must pass
  // { listState } — passing the bare object loses activeTab on return.
  assert.match(
    profile,
    /navigate\(returnTo,\s*listState\s*\?\s*\{\s*state:\s*\{\s*listState\s*\}\s*\}\s*:\s*undefined\)/,
  );
});

test("Plantilla profile keeps its own origin-aware back logic", () => {
  const plantilla = read("../src/pages/EmployeeProfile.jsx");
  assert.match(plantilla, /location\.state\?\.returnTo/);
  assert.match(plantilla, /listReturnTo/);
});
