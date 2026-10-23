import { PDFDocument } from "pdf-lib";

// Joins PDF Blobs into one document, keeping every source's own pages,
// page sizes and layout — nothing is redrawn or re-flowed. Used by the
// Employee Profile's All Data export, where each section stays exactly the
// document it is on its own.
export async function mergePDFBlobs(blobs = []) {
  const merged = await PDFDocument.create();

  for (const blob of blobs) {
    if (!blob) continue;

    const source = await PDFDocument.load(
      new Uint8Array(await blob.arrayBuffer()),
    );
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }

  return new Blob([await merged.save()], { type: "application/pdf" });
}
