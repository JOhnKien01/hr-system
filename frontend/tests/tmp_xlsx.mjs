// Temporary: dumps the non-empty cells of Service_Record-1.xlsx so the
// export's cell map can be checked against the real template.
import fs from "node:fs";
import JSZip from "jszip";

const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/Service_Record-1.xlsx"));
const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");

const shared = [];
if (zip.file("xl/sharedStrings.xml")) {
  const ss = await zip.file("xl/sharedStrings.xml").async("string");
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  let s;
  while ((s = siRe.exec(ss))) {
    const parts = [...s[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]);
    shared.push(parts.join(""));
  }
}

const cellRe = /<c r="([A-Z]+\d+)"([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
let m;
while ((m = cellRe.exec(xml))) {
  const ref = m[1];
  const attrs = m[2];
  const inner = m[3] || "";
  const isShared = /t="s"/.test(attrs);
  const text = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
  const val = /<v>([\s\S]*?)<\/v>/.exec(inner);
  let value = text ? text[1] : val ? val[1] : "";
  if (isShared && val) value = shared[Number(val[1])] ?? `??${val[1]}??`;
  if (!String(value).trim()) continue;
  console.log(`${ref}\t${JSON.stringify(value)}`);
}
