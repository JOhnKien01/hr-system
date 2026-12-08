/**
 * Escapes a value for a CSV cell: quotes it when it contains a comma,
 * double-quote, or newline, and doubles any embedded double-quotes.
 */
export function escapeCsv(value) {
  const str = String(value === null || value === undefined ? "" : value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Triggers a browser download of `rows` as a CSV file named `fileName`.
 * `headers` is an array of strings; each entry in `rows` is an array of
 * raw (unescaped) values — escaping happens here. A UTF-8 BOM is written
 * first so Excel opens non-ASCII values (peso signs, ñ, etc.) correctly.
 *
 * `headers` may be empty when the rows already carry their own header
 * block (the CSV document template) — no blank line is written then.
 */
export async function downloadCSVFile(fileName, headers = [], rows = []) {
  const lines = [
    ...(headers.length ? [headers.map(escapeCsv).join(",")] : []),
    ...rows.map((row) => row.map(escapeCsv).join(",")),
  ];

  const csv = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  return saveBlobToFile(blob, fileName);
}

// Saves `blob` to a user-chosen location when the File System Access API is
// available, so cancellation (AbortError) can be detected reliably. Falls
// back to a plain download otherwise. Returns one of:
//   "saved"      - bytes were written to the chosen file
//   "canceled"   - the user dismissed the save dialog
//   "initiated"  - a standard download was triggered (completion unknown)
//   "failed"     - writing the chosen file failed
export async function saveBlobToFile(blob, fileName) {
  if (typeof window === "undefined" || typeof window.showSaveFilePicker !== "function") {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "document";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return "initiated";
  }

  let handle;
  try {
    handle = await window.showSaveFilePicker({ suggestedName: fileName });
  } catch (err) {
    if (err && err.name === "AbortError") return "canceled";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "document";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return "initiated";
  }

  try {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "saved";
  } catch (err) {
    if (err && err.name === "AbortError") return "canceled";
    return "failed";
  }
}

// Triggers a browser download of a PDF Blob. Returns the save outcome.
export async function savePDFBlob(blob, fileName) {
  return saveBlobToFile(blob, fileName);
}

// Opens a Save dialog so the user can pick the folder/filename,
// then writes the PDF there. Falls back to doc.save() when the
// File System Access API is missing or the write fails.
export async function savePDFDocument(doc, fileName) {
  return savePDFBlob(doc.output("blob"), fileName);
}

