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
export function downloadCSVFile(fileName, headers = [], rows = []) {
  const lines = [
    ...(headers.length ? [headers.map(escapeCsv).join(",")] : []),
    ...rows.map((row) => row.map(escapeCsv).join(",")),
  ];

  const csv = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

// Triggers a browser download of a PDF Blob. Opens a Save dialog so the
// user can pick the folder/filename when the browser supports it, and
// falls back to a plain download otherwise.
export async function savePDFBlob(blob, fileName) {
  const download = () => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (typeof window.showSaveFilePicker !== "function") {
    download();
    return;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: fileName,
      types: [{ description: "PDF File", accept: { "application/pdf": [".pdf"] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    if (err && err.name === "AbortError") return; // user cancelled the dialog
    download(); // picker blocked/unsupported → normal download
  }
}

// Opens a Save dialog so the user can pick the folder/filename,
// then writes the PDF there. Falls back to doc.save() when the
// File System Access API is missing or the write fails.
export async function savePDFDocument(doc, fileName) {
  await savePDFBlob(doc.output("blob"), fileName);
}

