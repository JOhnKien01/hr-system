import { useMemo, useState } from "react";
import { FileSignature } from "lucide-react";

import ExportPreviewModal from "./ExportPreviewModal";
import {
  buildRecordListRows,
  exportRecordListPDF,
  recordListFileName,
} from "../../utils/recordListExport";

import "../../styles/components/RecordListExportButton.css";

// =========================================================
// RECORD LIST EXPORT BUTTON
//
// One row of records → one PDF, on the official letterhead. The button
// opens the same export preview modal the Employees page uses, with the
// PDF as the only format: the document on screen is the document the
// download writes.
//
// `columns` is a column set from utils/recordListExport.js
// ({ label, weight, get }) and `records` is whatever the page is
// currently showing — filtered and sorted, exactly like the table.
// =========================================================

export default function RecordListExportButton({
  label = "Export PDF",
  title,
  fileNameStem = "records",
  columns = [],
  records = [],
  className = "",
}) {
  const [open, setOpen] = useState(false);

  // The rows the document is built from — also its preview key, so a
  // filtered or refreshed list rebuilds the preview and an unchanged one
  // never does.
  const rows = useMemo(
    () => buildRecordListRows(columns, records),
    [columns, records],
  );

  const previewKey = useMemo(
    () => `${title}|${JSON.stringify(rows)}`,
    [title, rows],
  );

  const buildPdf = () =>
    exportRecordListPDF(columns, records, { title, stem: fileNameStem, save: false });

  const downloadPdf = () =>
    exportRecordListPDF(columns, records, {
      title,
      fileName: recordListFileName(fileNameStem, "pdf"),
    });

  return (
    <>
      <button
        type="button"
        className={`record-list-export-btn${className ? ` ${className}` : ""}`}
        onClick={() => setOpen(true)}
        disabled={records.length === 0}
        title={
          records.length === 0
            ? "No records to export"
            : `Export the records in view as a PDF`
        }
      >
        <FileSignature size={16} />
        <span>{label}</span>
      </button>

      {open && (
        <ExportPreviewModal
          title={`Export ${title}`}
          formats={["pdf"]}
          formatHints={{ pdf: "Print-ready table of the records in view" }}
          previewKey={previewKey}
          buildPdf={buildPdf}
          onDownload={{ pdf: downloadPdf }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
