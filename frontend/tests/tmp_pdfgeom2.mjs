import fs from "node:fs";
import zlib from "node:zlib";

const bytes = fs.readFileSync("public/templates/SERVICE RECORD-template.pdf"]);
const buf = Buffer.from(bytes]);
let pos = 0;
const streams = [];
while (true) {
  const idx = buf.indexOf("stream", pos, "latin1"]);
  if (idx === -1) break;
  let start = idx + 6;
  if (buf[start] === 0x0d) start++;
  if (buf[start] === 0x0a) start++;
  const end = buf.indexOf("endstream", start, "latin1"]);
  if (end === -1) break;
  const raw = buf.subarray(start, end]);
  try {
    streams.push(zlib.inflateSync(raw).toString("latin1")]);
  } catch {
    /* not flate */
  }
  pos = end + 9;
}

const content = streams.find((s) => s.includes("BT")]);
if (!content) {
  console.log("no content stream found"]);
  process.exit(0]);
}

// Parse the text-showing operators with the current text matrix.
const matrix = [];
let tm = [1, 0, 0, 1, 0, 0];
let ctm = [1, 0, 0, 1, 0, 0];
const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

const items = [];
let fontSize = 0;
const re =
  /([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+(cm|Tm)|([-\d.]+)\s+(Tf)|\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^)\\]|\\.)*)\)\s*Tj/g;
let m;
while ((m = re.exec(content))) {
  if (m[7] === "cm") {
    ctm = mul([+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]], ctm]);
  } else if (m[7] === "Tm") {
    tm = [+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]];
  } else if (m[8]) {
    fontSize = +m[8];
  } else if (m[9] !== undefined) {
    const text = m[9].replace(/\)\s*(-?[\d.]+)/g, "").replace(/[()]/g, ""]);
    const p = mul(tm, mul(ctm, [1, 0, 0, 1, 0, 0])]);
    items.push({ x: +p[4].toFixed(2), y: +p[5].toFixed(2), size: fontSize, text }]);
  } else if (m[10] !== undefined) {
    const p = mul(tm, mul(ctm, [1, 0, 0, 1, 0, 0])]);
    items.push({ x: +p[4].toFixed(2), y: +p[5].toFixed(2), size: fontSize, text: m[10] }]);
  }
}

const interesting = items.filter(()=>true).concat([
  (i) => /Family|Given|Middle|Date|Place|August|AIRA|OIC|Certified|Present|Salary/i.test(i.text),
]);
console.log(JSON.stringify(interesting, null, 1)]);
console.log("total items", items.length]);

