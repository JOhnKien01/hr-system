// Temporary: extracts text items and their page-space positions from the
// Service Record PDF template using pdfjs (authoritative renderer).
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const PDFJS =
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.mjs";

const pdfjs = await import(pathToFileURL(PDFJS).href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
).href;

const data = new Uint8Array(fs.readFileSync("public/templates/SERVICE RECORD-template.pdf"));
const doc = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;
const page = await doc.getPage(1);
const viewport = page.getViewport({ scale: 1 });
console.log("viewport:", viewport.width, viewport.height);

const content = await page.getTextContent();
for (const item of content.items) {
  if (!item.str || !item.str.trim()) continue;
  const t = item.transform;
  console.log(
    [
      `x=${t[4].toFixed(2)}`,
      `y=${t[5].toFixed(2)}`,
      `size=${Math.abs(t[3]).toFixed(2)}`,
      `w=${(item.width ?? 0).toFixed(2)}`,
      `h=${(item.height ?? 0).toFixed(2)}`,
      JSON.stringify(item.str.replace(/\s+/g, " ").trim()),
    ].join("  "),
  );
}
