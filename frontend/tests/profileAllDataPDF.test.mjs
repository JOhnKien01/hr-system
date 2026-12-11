import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  exportEmployeePersonalPDF,
  exportEmployeeProfileAllDataPDF,
  exportEmployeeServiceRecordsPDF,
  exportEmployeeSuspensionRecordsPDF,
} from "../src/utils/employeeExport.js";
import { exportEmployeeLeaveRecordsPDF } from "../src/utils/leaveRecordExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf"),
);
const SERVICE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf"),
);
const LEAVE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.pdf"),
);

const EMPLOYEE = {
  employee_id: "2024-0001",
  full_name: "Juan Dela Cruz",
  first_name: "Juan",
  last_name: "Dela Cruz",
  position_title: "Administrative Assistant",
  employment_status_name: "Permanent",
  salary_grade: "12",
  tin: "123456789",
};

const SERVICE_RECORDS = [
  {
    date_from: "2020-01-06",
    date_to: null,
    designation: "Administrative Assistant",
    status: "Permanent",
    salary: 30000,
    station: "Manila",
    leave_without_pay: "None",
    is_original_appointment: 1,
    separation_cause: "",
  },
];

const SUSPENSIONS = [
  {
    start_date: "2023-05-01",
    end_date: "2023-05-15",
    remarks: "Under investigation",
    status: "Cleared",
  },
];

const LEAVE_RECORDS = [
  {
    period: "2025-01",
    particulars: "Vacation leave",
    vlEarned: 1.25,
    dateTaken: "2025-01-05",
  },
];

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every page text of a PDF, decoded from its content streams. pdf-lib writes
// text as hex strings, so those are turned back into characters.
async function pageText(doc, index) {
  const page = doc.getPage(index);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];

  let text = "";

  const decode = (stream) =>
    Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");

  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    text += decode(stream);
  }

  // Embedded pages (leave record placed on portrait paper) keep their text
  // inside Form XObject streams.
  const resources = page.node.Resources?.();
  const xobj = resources?.lookup?.(PDFName.of("XObject"), PDFDict);
  if (xobj?.entries) {
    for (const [, value] of xobj.entries()) {
      const stream = doc.context.lookup(value);
      if (!(stream instanceof PDFRawStream)) continue;
      const subtype = stream.dict?.lookup?.(PDFName.of("Subtype"))?.toString?.();
      if (subtype && subtype !== "/Form") continue;
      try {
        text += decode(stream);
      } catch {
        // Ignore undecodable embedded assets.
      }
    }
  }

  return text.replace(/<([0-9A-Fa-f\s]+)>\s*Tj/g, (_, hex) => {
    const clean = hex.replace(/\s+/g, "");
    let out = "";
    for (let i = 0; i < clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    return out;
  });
}

const allPageText = async (doc) => {
  const pages = [];
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    pages.push(await pageText(doc, index));
  }
  return pages;
};

test("the profile PDF preview never passes null service records", () => {
  const page = fs.readFileSync(
    path.join(here, "..", "src", "pages", "EmployeeProfile.jsx"),
    "utf8",
  );
  const historyPreview = page.match(
    /if \(exportTarget === "history"\) \{[\s\S]*?exportEmployeeServiceRecordsPDF\(([\s\S]*?)\);/,
  );
  assert.ok(historyPreview, "the history PDF preview branch must exist");
  assert.match(
    historyPreview[1],
    /serviceRecords \|\| \[\]/,
    "the preview must use an empty list until history loads",
  );
});

test("the personal PDF follows the four-section profile order", async () => {
  const blob = await exportEmployeePersonalPDF(
    {
      ...EMPLOYEE,
      sex: "Female",
      civil_status_code: "Married",
      maiden_name: "Jane Smith",
      birthplace: "Baguio City",
    },
    { save: false, templateBytes: TEMPLATE_BYTES },
  );
  const text = await pageText(await PDFDocument.load(await bytesOf(blob)), 0);

  const at = (label) => {
    const index = text.indexOf(label);
    assert.ok(index >= 0, `${label} must print`);
    return index;
  };

  const order = [
    "PERSONAL INFORMATION",
    "Full Name",
    "Maiden Name",
    "Sex",
    "Date of Birth",
    "Birthplace",
    "Civil Status",
    "Citizenship",
    "TIN",
    "Eligibility",
    "PLANTILLA INFORMATION",
    "Plantilla Item No.",
    "Position Title",
    "Salary Grade",
    "Step",
    "Annual Salary",
    "Area",
    "Area Type",
    "Position Level",
    "P/A Attribute",
    "Operating Unit",
    "Place of Assignment",
    "APPOINTMENT INFORMATION",
    "Original Appointment",
    "Last Promotion",
    "Employment Status",
    "CONTACT INFORMATION",
    "Email Address",
    "Mobile Number",
    "Residential Address",
  ].map(at);

  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
    "sections and fields must print in profile order",
  );

  for (const removed of ["Employment Type", "Designation", "Last Promotion Designation"]) {
    assert.ok(!text.includes(removed), `${removed} must not print`);
  }
});

test("the personal PDF shows one full name and an optional maiden name", async () => {
  const withMaiden = {
    ...EMPLOYEE,
    sex: "Female",
    civil_status_code: "Married",
    maiden_name: "Jane Smith",
    birthplace: "Baguio City",
  };
  const blob = await exportEmployeePersonalPDF(withMaiden, {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const text = await pageText(await PDFDocument.load(await bytesOf(blob)), 0);

  assert.ok(text.includes("Full Name"), "the full-name field prints");
  assert.ok(text.includes("Juan Dela Cruz"), "the whole name is one value");
  assert.ok(text.includes("Maiden Name"), "a stored maiden name prints");
  assert.ok(text.includes("Jane Smith"), "the maiden value prints");
  assert.ok(text.includes("Birthplace"), "birthplace is exported");
  assert.ok(text.includes("Baguio City"), "the birthplace value prints");
  assert.ok(!text.includes("Last Name"), "no separate last-name field");
  assert.ok(!text.includes("First Name"), "no separate first-name field");
  assert.ok(!text.includes("Middle Name"), "no separate middle-name field");

  const withoutMaiden = await exportEmployeePersonalPDF(EMPLOYEE, {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const noMaidenText = await pageText(
    await PDFDocument.load(await bytesOf(withoutMaiden)),
    0,
  );
  assert.ok(!noMaidenText.includes("Maiden Name"), "empty maiden name is omitted");
});

test("the All Data PDF is the four profile documents, page for page", async () => {
  const personal = await exportEmployeePersonalPDF(EMPLOYEE, {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const service = await exportEmployeeServiceRecordsPDF(
    EMPLOYEE,
    SERVICE_RECORDS,
    { save: false, templateBytes: SERVICE_RECORD_TEMPLATE_BYTES },
  );
  const suspension = await exportEmployeeSuspensionRecordsPDF(
    EMPLOYEE,
    SUSPENSIONS,
    { save: false, templateBytes: TEMPLATE_BYTES },
  );
  const leave = await exportEmployeeLeaveRecordsPDF(
    EMPLOYEE,
    LEAVE_RECORDS,
    { save: false, templateBytes: LEAVE_RECORD_TEMPLATE_BYTES },
  );

  const personalPages = (await PDFDocument.load(await bytesOf(personal)))
    .getPageCount();
  const servicePages = (await PDFDocument.load(await bytesOf(service)))
    .getPageCount();
  const suspensionPages = (await PDFDocument.load(await bytesOf(suspension)))
    .getPageCount();
  const leavePages = (await PDFDocument.load(await bytesOf(leave))).getPageCount();

  const combined = await exportEmployeeProfileAllDataPDF(
    EMPLOYEE,
    { serviceRecords: SERVICE_RECORDS, suspensions: SUSPENSIONS, leaveRecords: LEAVE_RECORDS },
    {
      save: false,
      templateBytes: {
        personal: TEMPLATE_BYTES,
        service: SERVICE_RECORD_TEMPLATE_BYTES,
        suspension: TEMPLATE_BYTES,
        leave: LEAVE_RECORD_TEMPLATE_BYTES,
      },
    },
  );

  assert.ok(combined instanceof Blob);
  assert.equal(combined.type, "application/pdf");

  const head = new TextDecoder().decode(await combined.slice(0, 5).arrayBuffer());
  assert.equal(head, "%PDF-");

  const doc = await PDFDocument.load(await bytesOf(combined));
  assert.equal(
    doc.getPageCount(),
    personalPages + servicePages + suspensionPages + leavePages,
    "no page may be dropped or duplicated",
  );

  const pages = await allPageText(doc);

  // 1) The Personal Information document opens the file.
  assert.ok(pages[0].includes("PERSONAL INFORMATION"));
  assert.ok(pages[0].includes("Dela Cruz"));

  // 2) The official Service Record form follows on its own pages.
  const serviceStart = pages.findIndex((text) => text.includes("Date/Cause"));
  assert.equal(
    serviceStart,
    personalPages,
    "the service record must start right after the personal pages",
  );
  assert.ok(pages[serviceStart].includes("Assistant"));

  // 3) The Leave Records document follows the service record.
  const leaveStart = pages.findIndex((text) => text.includes("TOTAL BALANCE"));
  assert.equal(
    leaveStart,
    personalPages + servicePages,
    "the leave record must start right after the service pages",
  );
  assert.ok(pages[leaveStart].includes("TOTAL BALANCE"));

  // The leave record sits on portrait A4 paper in the merged document,
  // while its content remains the landscape leave form.
  for (let index = leaveStart; index < leaveStart + leavePages; index += 1) {
    const { width, height } = doc.getPage(index).getSize();
    assert.ok(Math.abs(width - 595.28) < 0.01, `leave page ${index} is portrait width`);
    assert.ok(Math.abs(height - 841.89) < 0.01, `leave page ${index} is portrait height`);
  }

  // 4) The suspension document closes the file.
  const suspensionStart = pages.findIndex((text) =>
    text.includes("Under investigation"),
  );
  assert.equal(
    suspensionStart,
    personalPages + servicePages + leavePages,
    "the suspension records must start right after the leave pages",
  );
  assert.ok(pages[suspensionStart].includes("SUSPENSION HISTORY"));

  // The suspension document hides the employee id, exactly like the
  // personal one: neither the label nor the value may be printed.
  const suspensionText = pages.slice(suspensionStart).join("\n");
  assert.ok(!suspensionText.includes("Employee ID"));
  assert.ok(!suspensionText.includes(EMPLOYEE.employee_id));
});

test("an employee with no history still gets all four profile documents", async () => {
  const combined = await exportEmployeeProfileAllDataPDF(
    EMPLOYEE,
    { serviceRecords: [], suspensions: [], leaveRecords: [] },
    {
      save: false,
      templateBytes: {
        personal: TEMPLATE_BYTES,
        service: SERVICE_RECORD_TEMPLATE_BYTES,
        suspension: TEMPLATE_BYTES,
        leave: LEAVE_RECORD_TEMPLATE_BYTES,
      },
    },
  );

  const doc = await PDFDocument.load(await bytesOf(combined));
  const pages = await allPageText(doc);

  assert.ok(doc.getPageCount() >= 4, "each document still takes a page");
  assert.ok(pages[0].includes("PERSONAL INFORMATION"));
  assert.ok(pages.some((text) => text.includes("Date/Cause")));
  assert.ok(
    pages.some((text) => text.includes("No suspension records on file")),
  );
});
