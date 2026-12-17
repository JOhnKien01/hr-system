import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { xlsxWorkbookPreview } from "../src/utils/xlsxPreview.js";
import {
  buildEmployeeDataOnlyXLSX,
  DATA_ONLY_TEMPLATE_NAME,
} from "../src/utils/exportEmployeeDataOnlyXLSX.js";
import { fullEmployeeDataXlsxPreview } from "../src/utils/exportProfileXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "employee_data_only_template_xlsx.xlsx")
);
const PERSONAL_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template-with-header.csv.xlsx")
);
const SERVICE_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "service-record-template.xlsx")
);
const LEAVE_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.xlsx")
);
const FULL_DATA_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "FULL_DATA_INFO.xlsx")
);

const RELATED = {
  serviceRecords: {
    2843: [
      {
        date_from: "2020-01-06",
        designation: "Administrative Assistant",
        status: "Permanent",
        salary: 30000,
        station: "Manila",
      },
    ],
  },
  suspensions: {
    2843: [
      {
        start_date: "2023-05-01",
        end_date: "2023-05-15",
        remarks: "Under investigation",
        status: "Cleared",
      },
    ],
  },
  leaveRecords: {},
};

const OPTIONS = {
  templateBytes: {
    personal: PERSONAL_TEMPLATE_BYTES,
    service: SERVICE_TEMPLATE_BYTES,
    leave: LEAVE_TEMPLATE_BYTES,
    full: FULL_DATA_TEMPLATE_BYTES,
  },
};

const EMPLOYEE = {
  employee_id: 2843, first_name: "Juan", middle_name: "Santos", last_name: "Dela Cruz",
  full_name: "Juan Santos Dela Cruz", sex: "Male", date_of_birth: "1990-04-12",
  civil_status_code: "Married", citizenship_code: "Filipino", tin: "123456789",
  email_address: "juan.delacruz@dotr.gov.ph", mobile_number: "09171234567",
  residential_address: "12 Magallanes Drive", employment_type: "Official",
  employment_status_name: "Permanent", employment_status_id: 3, eligibility: "Career Eligible",
  origin_appointment: "2015-01-06", salary: 30000, step: 1, separation_date: null,
  separation_cause: null, position_id: 77, position_title: "Administrative Assistant",
  position_code: "DOTrB-ENG2", plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017", plantilla_id: 66,
  item_number: "66", plantilla_year: "2017", salary_grade: "12", position_level_name: "Technical",
  position_level_code: "T", designation: "Administrative Assistant", p_pa_attribute: "1",
  operating_unit_name: "Cordillera Administrative Region", operating_unit_id: 5,
  place_name: "Baguio City", place_id: 12, area_name: "Cordillera", area_code: "R",
  area_type_name: "Regional", area_type_code: "R", last_promotion: "2020-01-06",
  last_promotion_designation: "Administrative Officer I",
};

test("the Employee Data Only workbook previews its own cells", async () => {
  const bytes = await buildEmployeeDataOnlyXLSX(TEMPLATE_BYTES, [EMPLOYEE]);
  const preview = xlsxWorkbookPreview(bytes);

  assert.equal(preview.sheets.length, 1);
  const sheet = preview.sheets[0];
  assert.ok(sheet.name, "the worksheet must be named");
  assert.ok(sheet.rows.length >= 2, "the header row and the data row must be there");
  assert.ok(
    sheet.rows.some((row) => row.includes("Administrative Assistant")),
    "the position must be in the preview",
  );
  assert.ok(
    sheet.rows.some((row) => row.join(" ").includes("Dela Cruz")),
    "the employee name must be in the preview",
  );
});

test("the Full Employee Data workbook previews its own cells", async () => {
  const preview = await fullEmployeeDataXlsxPreview(
    [EMPLOYEE],
    RELATED,
    OPTIONS,
  );

  assert.deepEqual(
    preview.sheets.map((sheet) => sheet.name),
    ["FULL DATA "],
    "one sheet holds every employee as a row",
  );

  const hasText = (sheet, text) =>
    sheet.rows.some((row) => row.join(" ").includes(text));

  assert.ok(
    hasText(preview.sheets[0], "Administrative Assistant"),
    "the position must be previewed",
  );
  assert.ok(
    hasText(preview.sheets[0], "Dela Cruz"),
    "the employee name must be previewed",
  );
  assert.ok(
    hasText(preview.sheets[0], "Under investigation"),
    "the suspension remarks must be previewed",
  );
});

test("the data-only template is the one the preview fetches", () => {
  assert.equal(DATA_ONLY_TEMPLATE_NAME, "employee_data_only_template_xlsx.xlsx");
  assert.ok(
    fs.existsSync(
      path.join(here, "..", "public", "templates", DATA_ONLY_TEMPLATE_NAME),
    ),
    "the template must exist in public/templates",
  );
});
