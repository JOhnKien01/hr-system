// Temporary: checks whether a white cover rectangle actually hides the
// template's placeholder text.
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";

const bytes = fs.readFileSync("public/templates/SERVICE RECORD-template.pdf");
const doc = await PDFDocument.load(bytes);
const page = doc.getPage(0);

// Cover the three name placeholders with white, no text on top.
page.drawRectangle({ x: 107, y: 786, width: 65, height: 12, color: { type: "RGB", red: 1, green: 1, blue: 1 } });
page.drawRectangle({ x: 215, y: 786, width: 60, height: 12, color: { type: "RGB", red: 1, green: 1, blue: 1 } });
page.drawRectangle({ x: 336, y: 787, width: 62, height: 12, color: { type: "RGB", red: 1, green: 1, blue: 1 } });

fs.writeFileSync("tests/tmp_cover.pdf", await doc.save());
console.log("ok");
