// Temporary: extracts the Service Record template's grid lines with pdfjs,
// tracking the CTM so the coordinates come out in PDF user space.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const PDFJS =
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.mjs";

const pdfjs = await import(pathToFileURL(PDFJS).href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
  "C:/Users/John Kien/AppData/Local/npm-cache/_npx/4621e4bc8291f83f/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
).href;

const file = process.argv[2] || "public/templates/SERVICE RECORD-template.pdf";
const data = new Uint8Array(fs.readFileSync(file));
const doc = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;
const page = await doc.getPage(1);
const ops = pdfjs.OPS;

const list = await page.getOperatorList();
const fn = list.fnArray;
const ar = list.argsArray;

// pdf.js Util.transform(m1, m2) — PDF row-vector convention.
const transform = (m1, m2) => [
  m1[0] * m2[0] + m1[1] * m2[2],
  m1[0] * m2[1] + m1[1] * m2[3],
  m2[0] * m1[2] + m2[1] * m1[3],
  m2[0] * m1[4] + m2[1] * m1[5] + m2[4],
  m1[2] * m2[2] + m1[3] * m2[3],
  m2[2] * m1[4] + m2[3] * m1[5] + m2[5],
];
const apply = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

let ctm = [1, 0, 0, 1, 0, 0];
const stack = [];
const segs = [];

for (let i = 0; i < fn.length; i++) {
  const op = fn[i];
  if (op === ops.save) {
    stack.push(ctm);
  } else if (op === ops.restore) {
    ctm = stack.pop() || ctm;
  } else if (op === ops.transform) {
    ctm = transform(ar[i], ctm);
  } else if (op === ops.constructPath) {
    // args[1] is an array of flat-coordinate records; each record holds the
    // op code followed by its arguments.
    const flat = Object.values(ar[i][1][0]);
    let k = 0;
    let cur = null;
    while (k < flat.length) {
      const o = flat[k++];
      if (o === 0) {
        cur = [flat[k], flat[k + 1]];
        k += 2;
      } else if (o === 1) {
        const p = [flat[k], flat[k + 1]];
        k += 2;
        if (cur) segs.push([apply(ctm, ...cur), apply(ctm, ...p)]);
        cur = p;
      } else if (o === 4) {
        /* closePath */
      } else {
        k += 6; // curve
      }
    }
  }
}

const horizontal = segs
  .filter(([a, b]) => Math.abs(a[1] - b[1]) < 0.8 && Math.abs(a[0] - b[0]) > 1)
  .map(([a, b]) => ({ y: a[1], x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]) }))
  .sort((a, b) => b.y - a.y);

const vertical = segs
  .filter(([a, b]) => Math.abs(a[0] - b[0]) < 0.8 && Math.abs(a[1] - b[1]) > 1)
  .map(([a, b]) => ({ x: a[0], y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) }))
  .sort((a, b) => a.x - b.x);

console.log("--- HORIZONTAL RULES (PDF user space, y up) ---");
console.log(horizontal.map((o) => `y=${o.y.toFixed(2)}  x=${o.x1.toFixed(1)}..${o.x2.toFixed(1)}`).join("\n"));
console.log("--- VERTICAL RULES ---");
console.log(vertical.map((o) => `x=${o.x.toFixed(2)}  y=${o.y1.toFixed(1)}..${o.y2.toFixed(1)}`).join("\n"));
