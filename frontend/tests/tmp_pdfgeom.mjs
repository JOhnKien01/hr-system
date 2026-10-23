// Temporary: reads the Service Record PDF template and prints where its
// text and its table rules sit on the page.
import fs from "node:fs";
import zlib from "node:zlib";

const buf = Buffer.from(fs.readFileSync("public/templates/SERVICE RECORD-template.pdf"));
const raw = buf.toString("latin1");

const objects = new Map();
const objRe = /(\d+)\s+(\d+)\s+obj\b/g;
let m;
while ((m = objRe.exec(raw))) {
  const num = Number(m[1]);
  const start = m.index + m[0].length;
  const end = raw.indexOf("endobj", start);
  objects.set(num, { start, end, text: raw.slice(start, end) });
}

function streamOf(objNum) {
  const obj = objects.get(objNum);
  if (!obj) return null;
  const sIdx = obj.text.indexOf("stream");
  if (sIdx === -1) return null;
  let start = obj.start + sIdx + 6;
  if (buf[start] === 0x0d) start++;
  if (buf[start] === 0x0a) start++;
  const eIdx = raw.indexOf("endstream", start);
  const slice = buf.subarray(start, eIdx);
  const dict = obj.text.slice(0, sIdx);
  if (/\/FlateDecode/.test(dict)) {
    try {
      return zlib.inflateSync(slice).toString("latin1");
    } catch {
      try {
        return zlib.inflateRawSync(slice).toString("latin1");
      } catch {
        return null;
      }
    }
  }
  return slice.toString("latin1");
}

function parseCMap(text) {
  const map = new Map();
  let m2;
  const re = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m2 = re.exec(text))) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p;
    while ((p = pairRe.exec(m2[1]))) map.set(p[1].toLowerCase(), p[2]);
  }
  const re2 = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m2 = re2.exec(text))) {
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p;
    while ((p = rangeRe.exec(m2[1]))) {
      const start = parseInt(p[1], 16);
      const end = parseInt(p[2], 16);
      const dst = parseInt(p[3], 16);
      for (let i = start; i <= end; i++) {
        map.set(i.toString(16).padStart(p[1].length, "0"), (dst + (i - start)).toString(16));
      }
    }
  }
  return map;
}

function decodeText(codes, map) {
  let out = "";
  for (const code of codes) {
    const short = code.toString(16);
    const mapped = map.get(short.padStart(4, "0")) ?? map.get(short) ?? map.get(short.padStart(2, "0"));
    if (!mapped) continue;
    out += String.fromCharCode(mapped.length >= 4 ? parseInt(mapped.slice(0, 4), 16) : parseInt(mapped, 16));
  }
  return out;
}

const pageObjs = [...objects.entries()]
  .filter(([, o]) => /\/Type\s*\/Page\b/.test(o.text) && !/\/Type\s*\/Pages\b/.test(o.text))
  .map(([n]) => n)
  .sort((a, b) => a - b);

const pageText = objects.get(pageObjs[0]).text;
const fontMap = new Map();
const resMatch = pageText.match(/\/Font\s*<<([\s\S]*?)>>/);
if (resMatch) {
  const refRe = /\/(\w+)\s+(\d+)\s+0\s+R/g;
  let r;
  while ((r = refRe.exec(resMatch[1]))) {
    const fontObj = objects.get(Number(r[2]));
    if (!fontObj) continue;
    const tu = fontObj.text.match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
    let map = new Map();
    if (tu) {
      const cmap = streamOf(Number(tu[1]));
      if (cmap) map = parseCMap(cmap);
    }
    fontMap.set(r[1], map);
  }
}

const contentRefs = [...pageText.matchAll(/\/Contents\s+(\d+)\s+0\s+R/g)].map((x) => Number(x[1]));
const content = contentRefs.map((n) => streamOf(n)).filter(Boolean).join("\n");

// PDF row-vector convention: mul(a, b) applies a first, then b.
const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
const point = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

const tokens = content.match(/(\[[^\]]*\]|\([^)]*\)|<[0-9A-Fa-f\s]*>|[-+]?[\d.]+|\/[^\s/][^\s]*|[A-Za-z'"*]+)/g) || [];

let ctm = [1, 0, 0, 1, 0, 0];
let tm = [1, 0, 0, 1, 0, 0];
let tlm = [1, 0, 0, 1, 0, 0];
let fontName = null;
let fontSize = 0;
let path = [];
const stack = [];
const gstack = [];
const texts = [];
const lines = [];

for (let i = 0; i < tokens.length; i++) {
  const t = tokens[i];
  if (/^[-+]?[\d.]+$/.test(t)) {
    stack.push(Number(t));
    continue;
  }
  if (t.startsWith("[")) {
    const body = t.slice(1, -1);
    const parts = body.match(/\((?:[^)\\]|\\.)*\)|<[0-9A-Fa-f\s]*>|[-+]?[\d.]+/g) || [];
    stack.push({ arr: parts });
    continue;
  }
  if (t.startsWith("(") || (t.startsWith("<") && !t.startsWith("<<"))) {
    stack.push(t);
    continue;
  }
  if (t.startsWith("/")) {
    stack.push(t);
    continue;
  }

  switch (t) {
    case "cm": {
      ctm = mul(stack.slice(-6).map(Number), ctm);
      stack.length = 0;
      break;
    }
    case "q":
      gstack.push(ctm);
      stack.length = 0;
      break;
    case "Q":
      ctm = gstack.pop() || ctm;
      stack.length = 0;
      break;
    case "BT":
      tm = [1, 0, 0, 1, 0, 0];
      tlm = tm;
      stack.length = 0;
      break;
    case "ET":
      stack.length = 0;
      break;
    case "Tf": {
      fontSize = Number(stack[stack.length - 1]);
      fontName = String(stack[stack.length - 2]).slice(1);
      stack.length = 0;
      break;
    }
    case "Tm": {
      tm = stack.slice(-6).map(Number);
      tlm = tm;
      stack.length = 0;
      break;
    }
    case "Td": {
      const ty = Number(stack[stack.length - 2]);
      const tx = Number(stack[stack.length - 1]);
      // Td is relative to the previous line matrix, not the text matrix.
      tlm = mul([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm;
      stack.length = 0;
      break;
    }
    case "TD": {
      const ty = Number(stack[stack.length - 2]);
      const tx = Number(stack[stack.length - 1]);
      tlm = mul([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm;
      stack.length = 0;
      break;
    }
    case "m": {
      path = [point(ctm, Number(stack[stack.length - 2]), Number(stack[stack.length - 1]))];
      stack.length = 0;
      break;
    }
    case "l": {
      const to = point(ctm, Number(stack[stack.length - 2]), Number(stack[stack.length - 1]));
      if (path.length) lines.push([path[path.length - 1], to]);
      stack.length = 0;
      break;
    }
    case "TJ": {
      const arr = stack[stack.length - 1];
      if (arr && arr.arr) {
        const codes = [];
        for (const item of arr.arr) {
          if (typeof item === "number") continue;
          if (item.startsWith("(")) {
            for (const ch of item.slice(1, -1)) codes.push(ch.charCodeAt(0));
          } else if (item.startsWith("<")) {
            const hex = item.slice(1, -1).replace(/\s+/g, "");
            for (let k = 0; k + 1 < hex.length; k += 2) codes.push(parseInt(hex.slice(k, k + 2), 16));
          }
        }
        const trm = mul(tm, ctm);
        const text = decodeText(codes, fontMap.get(fontName) || new Map());
        if (text.trim()) texts.push({ x: +trm[4].toFixed(2), y: +trm[5].toFixed(2), size: fontSize, text: text.trim() });
      }
      stack.length = 0;
      break;
    }
    case "Tj": {
      const item = stack[stack.length - 1];
      if (typeof item === "string" && item.startsWith("(")) {
        const codes = [...item.slice(1, -1)].map((ch) => ch.charCodeAt(0));
        const trm = mul(tm, ctm);
        const text = decodeText(codes, fontMap.get(fontName) || new Map());
        if (text.trim()) texts.push({ x: +trm[4].toFixed(2), y: +trm[5].toFixed(2), size: fontSize, text: text.trim() });
      }
      stack.length = 0;
      break;
    }
    default:
      stack.length = 0;
  }
}

console.log("--- TEXT ---");
console.log(texts.map((o) => `${String(o.x).padStart(8)} ${String(o.y).padStart(8)}  size=${String(o.size).padStart(7)}  ${o.text.replace(/\s+/g, " ")}`).join("\n"));

console.log("--- HORIZONTAL RULES (y, x1..x2) ---");
const h = lines
  .map(([a, b]) => [a, b])
  .filter(([a, b]) => Math.abs(a[1] - b[1]) < 0.6)
  .map(([a, b]) => ({ y: +a[1].toFixed(2), x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]) }))
  .sort((p, q) => q.y - p.y);
console.log(h.map((o) => `y=${o.y}  x=${o.x1.toFixed(1)}..${o.x2.toFixed(1)}`).join("\n"));

console.log("--- VERTICAL RULES (x, y1..y2) ---");
const v = lines
  .filter(([a, b]) => Math.abs(a[0] - b[0]) < 0.6)
  .map(([a, b]) => ({ x: +a[0].toFixed(2), y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) }))
  .sort((p, q) => p.x - q.x);
console.log(v.map((o) => `x=${o.x}  y=${o.y1.toFixed(1)}..${o.y2.toFixed(1)}`).join("\n"));
