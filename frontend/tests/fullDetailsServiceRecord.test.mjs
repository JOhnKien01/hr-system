import test from "node:test";
import assert from "node:assert/strict";

import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import { exportEmployeeListPDF } from "../src/utils/employeeExport.js";

const EMPLOYEE = {
  employee_id: 2843,
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  full_name: "Juan Santos Dela Cruz",
  date_of_birth: "1990-04-12",
  employment_status_name: "Permanent",
  position_title: "Administrative Assistant",
  plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  operating_unit_name: "Cordillera Administrative Region",
  place_name: "Baguio City",
};

const OTHER_EMPLOYEE = {
  ...EMPLOYEE,
  employee_id: 2844,
  first_name: "Ana",
  middle_name: "Reyes",
  last_name: "Santos",
  full_name: "Ana Reyes Santos",
  position_title: "Records Officer",
};

// Each employee's own suspension history — the export must never mix them up.
const SUSPENSIONS = {
  2843: [
    {
      start_date: "2023-05-01",
      end_date: "2023-05-15",
      remarks: "Under investigation",
    },
  ],
  2844: [
    {
      start_date: "2024-01-01",
      end_date: "2024-02-01",
      remarks: "Late filing",
    },
  ],
};

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every text token of a page, decoded from its content streams, in drawing
// order (row by row).
async function pageTokens(doc, index) {
  const page = doc.getPage(index);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];
  const tokens = [];

  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;

    const raw = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    for (const match of raw.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      const clean = match[1].replace(/\s+/g, "");
      let out = "";
      for (let i = 0; i < clean.length; i += 2) {
        out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
      }
      tokens.push(out);
    }
  }

  return tokens;
}

async function build(employees, options = {}) {
  const blob = await exportEmployeeListPDF(employees, "full", {
    save: false,
    ...options,
  });

  const doc = await PDFDocument.load(await bytesOf(blob));
  const pages = [];

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    pages.push(await pageTokens(doc, index));
  }

  return { blob, doc, pages };
}

test("each picked employee gets one row with only their own records", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], {
    suspensions: SUSPENSIONS,
  });
  const tokens = pages.flat();
  const text = tokens.join(" ");

  const firstIndex = tokens.indexOf("Juan");
  const secondIndex = tokens.indexOf("Ana");
  assert.ok(firstIndex >= 0, "the first employee's row must be printed");
  assert.ok(secondIndex >= 0, "the second employee's row must be printed");
  assert.ok(firstIndex < secondIndex, "rows follow the picked order");

  assert.ok(
    tokens.slice(firstIndex, secondIndex).includes("Under"),
    "the first employee's own suspension is on their row",
  );
  assert.ok(
    !tokens.slice(secondIndex).includes("Under"),
    "the first employee's suspension must not appear on the next row",
  );
  assert.ok(
    text.includes("Late filing") || text.includes("Late"),
    "the second employee's suspension remarks are printed",
  );
});

test("the suspension total prints as months and days", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], {
    suspensions: SUSPENSIONS,
  });
  const text = pages.flat().join(" ");

  assert.ok(text.includes("14 days"), "14 days must be printed");
  assert.ok(text.includes("1 month"), "1 month must be printed for the second employee");
});

test("leave balances come from the employee's own balance, blank when absent", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], {
    suspensions: SUSPENSIONS,
    leaveBalances: {
      2843: { vl: 5.123, sl: 4.5, flMl: 0, spl: 1, wl: 2 },
    },
  });
  const tokens = pages.flat();

  const firstIndex = tokens.indexOf("Juan");
  const secondIndex = tokens.indexOf("Ana");
  const firstRow = tokens.slice(firstIndex, secondIndex).join(" ");
  const secondRow = tokens.slice(secondIndex).join(" ");

  assert.ok(firstRow.includes("5.12"), "the vacation leave balance is printed");
  assert.ok(firstRow.includes("4.50"), "the sick leave balance is printed");
  assert.ok(!secondRow.includes("5.12"), "another employee's balance must not be printed");
});

test("an employee with no records still gets a row", async () => {
  const { pages } = await build([EMPLOYEE], { suspensions: { 2843: [] } });
  const tokens = pages[0];

  assert.ok(tokens.includes("Juan"), "the employee's name is printed");
  assert.ok(tokens.includes("Baguio City"), "the place of assignment is printed");
  assert.ok(!tokens.includes("month") && !tokens.includes("days"), "no suspension total is printed");
});

test("without suspension histories the export still prints the row", async () => {
  const { doc, pages } = await build([EMPLOYEE]);

  assert.ok(doc.getPageCount() >= 1);
  assert.ok(pages[0].includes("Juan"));
  assert.ok(pages[0].includes("PLANTILLA INFORMATION"));
});
