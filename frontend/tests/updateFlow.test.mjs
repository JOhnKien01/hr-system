import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

import { parseReleaseNotes } from "../src/utils/releaseNotes.js";

const about = read("pages/SettingsAbout.jsx");
const banner = read("components/UpdateBanner.jsx");
const css = readFileSync(new URL("../src/styles/pages/Settings.css", import.meta.url), "utf8");

test("Settings About has one stage-aware update button and no modal or confirm step", () => {
  assert.doesNotMatch(about, /updateModalOpen|confirmInstall|closeUpdateModal|role="dialog"|Install now/);
  assert.match(about, /const handleUpdateAction = async \(\) => \{/);
  assert.match(about, /if \(!hasUpdate\) \{[\s\S]*?handleCheckUpdates\(\);/);
  assert.match(about, /if \(downloadedPath\) \{[\s\S]*?installDownloadedUpdate\(\);/);
  assert.match(about, /await startDownload\(updateResult\);/);
  assert.match(about, /\{primaryLabel\}/);
  const buttons = about.match(/<button\b/g) || [];
  assert.equal(buttons.length, 3, "only the stage button, Cancel download and the client connection test remain");
});

test("the new-update banner hides on Settings About and after selecting View update", () => {
  assert.match(banner, /location\.pathname\.startsWith\("\/settings\/about"\)/);
  assert.match(banner, /setDismissed\(true\);\s*navigate\("\/settings\/about", \{ state: \{ openUpdate: true \} \}\);/);
  assert.match(banner, /downloading \|\|\s*downloadedPath \|\|\s*installing/);
});

test("release notes render Markdown bold and bullets instead of raw asterisks", () => {
  const blocks = parseReleaseNotes("**Fixed**\n\n* Google sign-in works\n  * SHA-256: `abc`\n");
  assert.deepEqual(blocks, [
    { type: "paragraph", spans: [{ type: "bold", text: "Fixed" }] },
    {
      type: "list",
      items: [
        { depth: 0, spans: [{ type: "text", text: "Google sign-in works" }] },
        {
          depth: 1,
          spans: [
            { type: "text", text: "SHA-256: " },
            { type: "code", text: "abc" },
          ],
        },
      ],
    },
  ]);
  assert.match(about, /<ReleaseNotes text=\{updateResult\.notes\} \/>/);
  assert.doesNotMatch(about, /\{updateResult\.notes\}\s*\n/);
  assert.match(css, /\.settings-detail-row--update\s*\{[^}]*grid-template-columns:\s*max-content/);
});
