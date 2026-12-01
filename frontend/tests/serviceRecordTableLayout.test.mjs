import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import { buildServiceRecordPDF } from "../src/utils/serviceRecordForm.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const templateBytes = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf"),
);

const decodeHex = (hex) => {
  const clean = hex.replace(/\s+/g, "");
  let text = "";
  for (let i = 0; i + 1 < clean.length; i += 2) {
    text += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return text;
};

async function drawOps(records) {
  const blob = await buildServiceRecordPDF(
    { first_name: "Juan", last_name: "Dela Cruz" },
    records,
    {},
    { templateBytes },
  );
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  const page = doc.getPage(0);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];
  let raw = "";
  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    raw += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  }

  const texts = [];
  for (const block of raw.match(/BT[\s\S]*?ET/g) ?? []) {
    const at = /1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/.exec(block);
    if (!at) continue;
    for (const match of block.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      texts.push({ x: Number(at[1]), y: Number(at[2]), text: decodeHex(match[1]) });
    }
  }

  const lines = [];
  for (const match of raw.matchAll(
    /([\d.-]+) ([\d.-]+) m\s*\n([\d.-]+) ([\d.-]+) l\s*\nS/g,
  )) {
    lines.push({
      x1: Number(match[1]),
      y1: Number(match[2]),
      x2: Number(match[3]),
      y2: Number(match[4]),
    });
  }

  return { texts, lines };
}

const tableRowLines = (lines) =>
  lines.filter(
    (line) =>
      Math.abs(line.x1 - 54) < 0.5 && Math.abs(line.x2 - 558) < 0.5 && line.y1 < 630,
  );

const verticalLines = (lines) =>
  lines.filter(
    (line) =>
      Math.abs(line.x1 - line.x2) < 0.5 &&
      [54, 112, 165, 236, 280, 354, 435, 486, 558].some((x) => Math.abs(line.x1 - x) < 0.5) &&
      line.y1 > 600,
  );

test("multiple service records print and the borders stop at the last row", async () => {
  const records = [
    { date_from: "01/01/2020", date_to: "12/31/2020", designation: "Records Clerk", status: "Permanent", salary: "100", station: "Main Office", leave_without_pay: "5", separation_cause: "" },
    { date_from: "01/01/2021", date_to: null, designation: "Administrative Assistant", status: "Permanent", salary: "200", station: "Regional Office", leave_without_pay: "", separation_cause: "" },
  ];
  const { texts, lines } = await drawOps(records);

  for (const record of records) {
    assert.ok(
      texts.some((entry) => entry.text === record.date_from && entry.y > 580 && entry.y < 630),
      `${record.date_from} must print in the table`,
    );
  }

  const rowLines = tableRowLines(lines);
  const lastRowY = Math.min(...rowLines.map((line) => line.y1));
  const verticals = verticalLines(lines);
  assert.ok(verticals.length >= 9, "all nine column borders must print");
  for (const line of verticals) {
    assert.ok(
      Math.abs(line.y2 - lastRowY) < 0.5,
      `vertical border must stop at the last row (${line.y2} vs ${lastRowY})`,
    );
  }

  const compliance = texts.find((entry) => entry.text.startsWith("Issued in compliance"));
  assert.ok(compliance && compliance.y < lastRowY, "certification stays below the table");
});

test("long values wrap without pushing borders past the table", async () => {
  const records = [
    {
      date_from: "01/01/2019",
      date_to: "12/31/2019",
      designation: "Senior Administrative Assistant III",
      status: "Permanent",
      salary: "155,052.00",
      station: "Cordillera Administrative Region (DOTr - CAR)",
      leave_without_pay: "None",
      separation_cause: "Promotion",
    },
  ];
  const { texts, lines } = await drawOps(records);
  const rowLines = tableRowLines(lines);
  const lastRowY = Math.min(...rowLines.map((line) => line.y1));

  assert.ok(
    texts.some((entry) => entry.y > lastRowY && entry.y < 630 && entry.text.includes("Senior")),
    "the wrapped designation still prints in its row",
  );
  assert.ok(
    texts.some((entry) => entry.y > lastRowY && entry.y < 630 && entry.text.includes("Cordillera")),
    "the wrapped assignment still prints in its row",
  );
  for (const line of verticalLines(lines)) {
    assert.ok(line.y2 >= lastRowY - 0.5, "no border extends past the final row");
  }
});

test("a sparse record keeps its row instead of dropping the table", async () => {
  const { texts, lines } = await drawOps([{ date_from: "05/01/2018", designation: "Clerk" }]);
  const rowLines = tableRowLines(lines);
  const lastRowY = Math.min(...rowLines.map((line) => line.y1));

  assert.ok(texts.some((entry) => entry.text === "05/01/2018" && entry.y > lastRowY));
  assert.ok(texts.some((entry) => entry.text === "Clerk" && entry.y > lastRowY));
  assert.ok(verticalLines(lines).length >= 9);
});
