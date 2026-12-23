import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import JSZip from "jszip";
import * as XLSX from "xlsx";

import {
  buildProfileAllDataXLSX,
  profileAllDataXlsxPreview,
} from "../src/utils/exportProfileXLSX.js";
import { buildPersonalXLSX } from "../src/utils/employeeExport.js";
import { buildServiceRecordXLSX } from "../src/utils/exportServiceRecordXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(
    here,
    "..",
    "public",
    "templates",
    "Export-template-with-header.csv.xlsx",
  ),
);
const SERVICE_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "service-record-template.xlsx"),
);
const LEAVE_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.xlsx"),
);

const OPTIONS = {
  templateBytes: {
    personal: TEMPLATE_BYTES,
    service: SERVICE_TEMPLATE_BYTES,
    leave: LEAVE_TEMPLATE_BYTES,
  },
};

const EMPLOYEE = {
  employee_id: 2843,
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  full_name: "Juan Santos Dela Cruz",
  sex: "Male",
  date_of_birth: "1990-04-12",
  civil_status_code: "Married",
  citizenship_code: "Filipino",
  tin: "123456789",
  email_address: "juan.delacruz@dotr.gov.ph",
  mobile_number: "09171234567",
  position_title: "Administrative Assistant",
  plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  employment_status_name: "Permanent",
  salary: 30000,
  step: 1,
  suspension: [],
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

const RELATED = { serviceRecords: SERVICE_RECORDS, suspensions: SUSPENSIONS, leaveRecords: LEAVE_RECORDS };

const grid = (bytes, name) => {
  const workbook = XLSX.read(bytes, { type: "array" });
  return {
    names: workbook.SheetNames,
    rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], {
      header: 1,
      blankrows: false,
      defval: "",
    }),
  };
};

test("the All Data workbook is one sheet per profile document", async () => {
  const bytes = await buildProfileAllDataXLSX(EMPLOYEE, RELATED, OPTIONS);
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.deepEqual(workbook.SheetNames, [
    "Personal Information",
    "Service Record",
    "Leave Records",
    "Suspension Records",
  ]);
});

test("the personal sheet is the personal export, unchanged", async () => {
  const merged = await buildProfileAllDataXLSX(EMPLOYEE, RELATED, OPTIONS);
  const standalone = await buildPersonalXLSX(TEMPLATE_BYTES, EMPLOYEE);

  assert.deepEqual(
    grid(merged, "Personal Information").rows,
    grid(standalone, "Export-template-with-header").rows,
    "the letterhead, fields and formatting must be the personal document's own",
  );
});

test("the personal sheet follows the four-section profile order", async () => {
  const rows = grid(
    await buildPersonalXLSX(TEMPLATE_BYTES, {
      ...EMPLOYEE,
      sex: "Female",
      civil_status_code: "Married",
      maiden_name: "Jane Santos",
      birthplace: "Baguio City",
    }),
    "Export-template-with-header",
  ).rows;
  const labels = rows.map((row) => row[0]);
  const at = (label) => {
    const index = labels.indexOf(label);
    assert.ok(index >= 0, `${label} must be a row`);
    return index;
  };

  const order = [
    "PERSONAL INFORMATION",
    "Full Name",
    "Maiden Name",
    "Last Name",
    "First Name",
    "Middle Name",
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
    "sections and fields must use profile order",
  );

  for (const removed of ["Employment Type", "Designation", "Last Promotion Designation"]) {
    assert.ok(!labels.includes(removed), `${removed} must be removed`);
  }
});

test("the personal sheet keeps split names and adds maiden name and birthplace", async () => {
  const employee = {
    ...EMPLOYEE,
    sex: "Female",
    civil_status_code: "Married",
    maiden_name: "Jane Santos",
    birthplace: "Baguio City",
  };
  const rows = grid(await buildPersonalXLSX(TEMPLATE_BYTES, employee), "Export-template-with-header").rows;
  // The template's label sits in column D and its value in column G; with
  // blank rows removed those are indexes 0 and 3 of the parsed row.
  const valueOfLabel = (label) => rows.find((row) => row[0] === label)?.[3];

  for (const label of ["Last Name", "First Name", "Middle Name", "Maiden Name", "Birthplace"]) {
    assert.ok(valueOfLabel(label) !== undefined, `${label} must remain a column`);
  }
  assert.equal(valueOfLabel("Last Name"), "Dela Cruz");
  assert.equal(valueOfLabel("First Name"), "Juan");
  assert.equal(valueOfLabel("Middle Name"), "Santos");
  assert.equal(valueOfLabel("Maiden Name"), "Jane Santos");
  assert.equal(valueOfLabel("Birthplace"), "Baguio City");
});

test("the service sheet is the official Service Record workbook", async () => {
  const merged = await buildProfileAllDataXLSX(EMPLOYEE, RELATED, OPTIONS);
  const standalone = await buildServiceRecordXLSX(
    SERVICE_TEMPLATE_BYTES,
    EMPLOYEE,
    SERVICE_RECORDS,
    null,
  );

  assert.deepEqual(
    grid(merged, "Service Record").rows,
    grid(standalone, "Sheet1").rows,
    "the official form must be carried over as its own document",
  );
});

test("the service form keeps each field's name under its value", async () => {
  const bytes = await buildServiceRecordXLSX(
    SERVICE_TEMPLATE_BYTES,
    EMPLOYEE,
    SERVICE_RECORDS,
    {
      familyName: "Dela Cruz",
      givenName: "Juan",
      middleName: "Santos",
      dateOfBirth: "1990-04-12",
      placeOfBirth: "Baguio City",
    },
  );
  // Blank rows are kept, so a row's index is its row number - 1.
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets.Sheet1;
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    blankrows: true,
    defval: "",
  });

  // The name block opens the form: NAME: then the three names, each with
  // the field it belongs to printed beneath it — as the official form reads.
  assert.deepEqual(rows[9].slice(0, 7), [
    "NAME:",
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  assert.deepEqual(rows[10].slice(0, 6), [
    "",
    "Dela Cruz",
    "",
    "Juan",
    "",
    "Santos",
  ]);
  assert.deepEqual(rows[11].slice(0, 6), [
    "",
    "(Family Name)",
    "",
    "(Given Name)",
    "",
    "(Middle Name)",
  ]);

  // Date and place of birth are the row after the name labels in this
  // template, with their own names printed directly beneath.
  assert.deepEqual(rows[13].slice(0, 4), [
    "",
    "April 12, 1990",
    "",
    "Baguio City",
  ]);
  assert.deepEqual(rows[14].slice(0, 4), [
    "",
    "(Date of Birth)",
    "",
    "(Place)",
  ]);
  assert.deepEqual(
    rows[15].slice(0, 4),
    ["", "", "", ""],
    "nothing is pushed below the labels",
  );

  // The values keep the form's own boxes: family name beside the date, the
  // rest beside the place.
  const merges = sheet["!merges"].map((merge) => XLSX.utils.encode_range(merge));
  assert.ok(merges.includes("B14:C14"));
  assert.ok(merges.includes("D14:F14"));

  // The typography is the forced standard font: the value in bold Arial 12,
  // its field name under it in Arial 8.
  const zip = await JSZip.loadAsync(bytes);
  const stylesXml = await zip.file("xl/styles.xml").async("string");
  const sheetXml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const cellXfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/
    .exec(stylesXml)[1]
    .match(/<xf\b[^>]*?\/>|<xf\b[^>]*?>[\s\S]*?<\/xf>/g);
  const fonts = /<fonts[^>]*>([\s\S]*?)<\/fonts>/
    .exec(stylesXml)[1]
    .match(/<font\b[\s\S]*?<\/font>/g);
  const borders = /<borders[^>]*>([\s\S]*?)<\/borders>/
    .exec(stylesXml)[1]
    .match(/<border\b[\s\S]*?<\/border>/g);
  const look = (ref) => {
    const cell = new RegExp(
      `<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`,
    ).exec(sheetXml);
    const xf = cellXfs[Number(/\ss="(\d+)"/.exec(cell[1])?.[1] ?? 0)];
    const font = fonts[Number(/fontId="(\d+)"/.exec(xf)?.[1] ?? 0)];
    const border = borders[Number(/borderId="(\d+)"/.exec(xf)?.[1] ?? 0)];

    return {
      bold: /<b\/>/.test(font),
      size: Number(/<sz val="([\d.]+)"/.exec(font)?.[1]),
      family: /<name val="([^"]+)"/.exec(font)?.[1],
      centered: /horizontal="center"/.test(xf),
      rule: /<top style=/.test(border),
      underline: /<bottom style=/.test(border),
      vertical: /<(left|right) style=/.test(border),
    };
  };

  // The names: bold, on white space, their names under the one rule.
  const names = { bold: true, size: 12, family: "Arial", centered: false };
  assert.deepEqual(look("B11"), {
    ...names,
    rule: false,
    underline: false,
    vertical: false,
  });
  assert.deepEqual(look("B12"), {
    bold: false,
    size: 8,
    family: "Arial",
    centered: false,
    rule: true,
    underline: false,
    vertical: false,
  });

  // The date and place: bold, centred, above the second rule.
  assert.deepEqual(look("B14"), {
    ...names,
    centered: true,
    rule: false,
    underline: false,
    vertical: false,
  });
  assert.deepEqual(look("B15"), {
    bold: false,
    size: 8,
    family: "Arial",
    centered: true,
    rule: true,
    underline: false,
    vertical: false,
  });

  // Both rules run the full width of their blocks, not just under the cells
  // that hold a label — a merged box draws its edge one cell at a time.
  for (const ref of ["C12", "D12", "E12", "F12"]) {
    assert.deepEqual(look(ref), look("B12"), `${ref} carries the name rule`);
  }
  for (const ref of ["C14", "E14", "F14"]) {
    assert.deepEqual(look(ref), look("B14"), `${ref} carries no rule of its own`);
  }
  for (const ref of ["C15", "E15", "F15"]) {
    assert.deepEqual(look(ref), look("B15"), `${ref} carries the birthdate rule`);
  }

  // Two rules in all: none above the names, none above the birthdate, no box
  // around the margin note — and the sheet's grid switched off.
  for (const ref of ["B10", "C10", "D10", "E10", "F10", "B11", "D11", "F11", "B14"]) {
    assert.equal(look(ref).rule, false, `${ref} has no rule above it`);
    assert.equal(look(ref).underline, false, `${ref} has no rule under it`);
  }
  // G11 is the maiden-name line above the template's "(If married woman...)"
  // note, so it keeps the template's ruled style instead of a bare box.
  assert.equal(look("G11").underline, true, "G11 is the maiden-name line");
  assert.match(sheetXml, /<sheetView[^>]*showGridLines="0"/);
});

test("the suspension sheet is the suspension document", async () => {
  const bytes = await buildProfileAllDataXLSX(EMPLOYEE, RELATED, OPTIONS);
  const { rows } = grid(bytes, "Suspension Records");

  assert.ok(rows.some((row) => row[0] === "EMPLOYEE"));
  assert.ok(rows.some((row) => row[0] === "Name" && row[3].includes("Dela Cruz")));
  assert.ok(rows.some((row) => row[0] === "SUSPENSION RECORDS"));

  // The employee id is hidden data — the suspension document omits it,
  // exactly like the personal one.
  assert.ok(!rows.some((row) => row[0] === "Employee ID"));
  assert.ok(
    !rows.some((row) => row.some((cell) => cell === EMPLOYEE.employee_id)),
    "the suspension sheet must not carry the employee id value",
  );

  const header = rows.find((row) => row[0] === "NO.");
  assert.deepEqual(header.slice(0, 5), [
    "NO.",
    "START DATE",
    "END DATE",
    "REMARKS",
    "STATUS",
  ]);

  const record = rows.find((row) => row.includes("Under investigation"));
  assert.deepEqual(record.slice(0, 5), [
    "1",
    "May 1, 2023",
    "May 15, 2023",
    "Under investigation",
    "Cleared",
  ]);
});

test("an employee with no history still gets the suspension document", async () => {
  const bytes = await buildProfileAllDataXLSX(
    EMPLOYEE,
    { serviceRecords: [], suspensions: [] },
    OPTIONS,
  );
  const { rows } = grid(bytes, "Suspension Records");

  assert.ok(rows.some((row) => row.includes("No suspension records on file.")));
  assert.ok(!rows.some((row) => row[0] === "Employee ID"));
});

test("each sheet keeps its own letterhead, merges and styles", async () => {
  const bytes = await buildProfileAllDataXLSX(EMPLOYEE, RELATED, OPTIONS);
  const zip = await JSZip.loadAsync(bytes);
  const parts = Object.keys(zip.files).filter((path) => !zip.files[path].dir);

  // Every document's letterhead comes with it: 4 drawings and their images
  // (4 Personal Information + 2 Service Record + 4 Suspension Records + 1
  // Leave Records).
  assert.deepEqual(
    parts.filter((path) => /^xl\/drawings\/drawing\d+\.xml$/.test(path)).length,
    4,
  );
  assert.deepEqual(
    parts.filter((path) => /^xl\/media\/image\d+\.png$/.test(path)).length,
    12,
  );

  const styles = await zip.file("xl/styles.xml").async("string");
  const cellFormats = Number(
    /<cellXfs\b[^>]*count="(\d+)"/.exec(styles)[1],
  );

  for (const sheet of ["sheet1.xml", "sheet2.xml", "sheet3.xml", "sheet4.xml"]) {
    const xml = await zip.file(`xl/worksheets/${sheet}`).async("string");
    const used = [...xml.matchAll(/\ss="(\d+)"/g)].map(([, index]) => Number(index));

    assert.ok(used.length > 0, `${sheet} must style its cells`);
    assert.ok(
      Math.max(...used) < cellFormats,
      `${sheet} must only reference the merged style table`,
    );
    assert.match(xml, /<mergeCells\b/, `${sheet} keeps its merged letterhead`);
    assert.match(xml, /<drawing\b/, `${sheet} keeps its letterhead images`);
  }

  const workbook = await zip.file("xl/workbook.xml").async("string");
  assert.equal((workbook.match(/<sheet\b/g) || []).length, 4);

  const contentTypes = await zip.file("[Content_Types].xml").async("string");
  for (const part of [
    "/xl/worksheets/sheet2.xml",
    "/xl/worksheets/sheet3.xml",
    "/xl/worksheets/sheet4.xml",
    "/xl/drawings/drawing2.xml",
    "/xl/drawings/drawing3.xml",
    "/xl/drawings/drawing4.xml",
  ]) {
    assert.ok(contentTypes.includes(`PartName="${part}"`), `${part} is registered`);
  }
});

test("the preview shows the four documents, tab by tab", async () => {
  const preview = await profileAllDataXlsxPreview(EMPLOYEE, RELATED, OPTIONS);

  assert.deepEqual(
    preview.sheets.map((sheet) => sheet.name),
    ["Personal Information", "Service Record", "Leave Records", "Suspension Records"],
  );

  for (const sheet of preview.sheets) {
    assert.ok(sheet.rows.length > 0, `${sheet.name} must show its cells`);
    assert.equal(sheet.startRow, 1);
  }

  const [personal, service, leave, suspension] = preview.sheets;
  assert.ok(personal.rows.some((row) => row.includes("PERSONAL INFORMATION")));
  assert.ok(
    service.rows.some((row) => row.includes("Administrative Assistant")),
    "the service record rows must be in the preview",
  );
  assert.ok(
    suspension.rows.some((row) => row.includes("Under investigation")),
    "the suspension rows must be in the preview",
  );
  assert.ok(
    leave.rows.some((row) => row.includes("TOTAL BALANCE")),
    "the leave record rows must be in the preview",
  );
});
