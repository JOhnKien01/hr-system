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
  path.join(here, "..", "public", "templates", "Service_Record-1.xlsx"),
);

const OPTIONS = {
  templateBytes: {
    personal: TEMPLATE_BYTES,
    service: SERVICE_TEMPLATE_BYTES,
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

const RELATED = { serviceRecords: SERVICE_RECORDS, suspensions: SUSPENSIONS };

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

  // Every document's letterhead comes with it: 3 drawings and their images
  // (4 Personal Information + 2 Service Record + 4 Suspension Records).
  assert.deepEqual(
    parts.filter((path) => /^xl\/drawings\/drawing\d+\.xml$/.test(path)).length,
    3,
  );
  assert.deepEqual(
    parts.filter((path) => /^xl\/media\/image\d+\.png$/.test(path)).length,
    10,
  );

  const styles = await zip.file("xl/styles.xml").async("string");
  const cellFormats = Number(
    /<cellXfs\b[^>]*count="(\d+)"/.exec(styles)[1],
  );

  for (const sheet of ["sheet1.xml", "sheet2.xml", "sheet3.xml"]) {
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
  assert.equal((workbook.match(/<sheet\b/g) || []).length, 3);

  const contentTypes = await zip.file("[Content_Types].xml").async("string");
  for (const part of [
    "/xl/worksheets/sheet2.xml",
    "/xl/worksheets/sheet3.xml",
    "/xl/drawings/drawing2.xml",
    "/xl/drawings/drawing3.xml",
  ]) {
    assert.ok(contentTypes.includes(`PartName="${part}"`), `${part} is registered`);
  }
});

test("the preview shows the three documents, tab by tab", async () => {
  const preview = await profileAllDataXlsxPreview(EMPLOYEE, RELATED, OPTIONS);

  assert.deepEqual(
    preview.sheets.map((sheet) => sheet.name),
    ["Personal Information", "Service Record", "Suspension Records"],
  );

  for (const sheet of preview.sheets) {
    assert.ok(sheet.rows.length > 0, `${sheet.name} must show its cells`);
    assert.equal(sheet.startRow, 1);
  }

  const [personal, service, suspension] = preview.sheets;
  assert.ok(personal.rows.some((row) => row.includes("PERSONAL INFORMATION")));
  assert.ok(
    service.rows.some((row) => row.includes("Administrative Assistant")),
    "the service record rows must be in the preview",
  );
  assert.ok(
    suspension.rows.some((row) => row.includes("Under investigation")),
    "the suspension rows must be in the preview",
  );
});
