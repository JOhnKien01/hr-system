// Temporary: cover the name placeholders and write values, to check the
// cover actually hides the template's placeholder text.
import fs from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const bytes = fs.readFileSync("public/templates/SERVICE RECORD-template.pdf");
const doc = await PDFDocument.load(bytes);
const page = doc.getPage(0);
const font = await doc.embedFont(StandardFonts.TimesRoman);

const white = rgb(1, 1, 1);
page.drawRectangle({ x: 108, y: 786.5, width: 62, height: 11.5, color: white });
page.drawText("Santos", { x: 110.93, y: 787.93, size: 9.42, font, color: rgb(0, 0, 0) });

fs.writeFileSync("tests/tmp_cover2.pdf", await doc.save());
console.log("ok");
