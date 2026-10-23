// Temporary: extracts text positions from any PDF via pdfjs, so a generated
// file can be checked against the template's own text positions.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const PDFJS =
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.mjs";

const pdfjs = await import(pathToFileURL(PDFJS).href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
).href;

const file = process.argv[2] || "tests/tmp_sample.pdf";
const data = new Uint8Array(fs.readFileSync(file));
const doc = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;

for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  console.log(`--- page ${n} ---`);
  for (const item of content.items) {
    if (!item.str || !item.str.trim()) continue;
    const t = item.transform;
    console.log(
      `x=${t[4].toFixed(2)} y=${t[5].toFixed(2)} size=${Math.abs(t[3]).toFixed(2)} w=${(item.width ?? 0).toFixed(2)}  ${JSON.stringify(item.str.replace(/\s+/g, " ").trim())}`,
    );
  }
}
