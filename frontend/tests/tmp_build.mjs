// Temporary: builds a sample Service Record PDF so it can be eyeballed.
import fs from "node:fs";
import { buildServiceRecordPDF } from "../src/utils/serviceRecordForm.js";

const templateBytes = fs.readFileSync("public/templates/SERVICE RECORD-template.pdf");

const employee = {
  first_name: "Maria",
  middle_name: "Reyes",
  last_name: "Santos",
  date_of_birth: "1990-03-15",
  position_title: "Information Systems Analyst",
};

const records = [
  {
    date_from: "2015-06-01",
    date_to: "",
    designation: "Administrative Aide III",
    status: "Permanent",
    salary: "28000",
    station: "DOTR-CAR",
    leave_without_pay: "None",
    is_original_appointment: 1,
  },
  {
    date_from: "2019-01-15",
    date_to: "2023-05-31",
    designation: "Administrative Aide IV",
    status: "Permanent",
    salary: "31000",
    station: "DOTR-CAR Regional Office",
    leave_without_pay: "None",
    separation_cause: "",
  },
  {
    date_from: "2023-06-01",
    date_to: "",
    designation: "Information Systems Analyst I",
    status: "Permanent",
    salary: "42000",
    station: "DOTR-CAR",
    leave_without_pay: "None",
    separation_cause: "",
  },
];

const blob = await buildServiceRecordPDF(
  employee,
  records,
  {
    familyName: "Santos",
    givenName: "Maria",
    middleName: "Reyes",
    dateOfBirth: "March 15, 1990",
    placeOfBirth: "Baguio City",
    certificationDate: "October 22, 2026",
    signatoryName: "AIRA TERRESSA V. BATAC",
    signatoryPosition: "OIC Chief, Human Resource Management Section",
  },
  { templateBytes },
);

const buf = Buffer.from(await blob.arrayBuffer());
fs.writeFileSync("tests/tmp_sample.pdf", buf);
console.log("wrote", buf.length, "bytes");
