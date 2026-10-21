import { useEffect, useRef, useState } from "react";
import { Download, FileSignature, FileSpreadsheet, FileText, X } from "lucide-react";

// The modal chrome (overlay, frame, preview pane, buttons) is the
// certificate modal's own CSS — both modals must look the same.
import "../styles/components/CertificateModal.css";
import "../styles/components/ExportPreviewModal.css";

const FORMAT_META = {
  pdf: { label: "PDF", icon: FileSignature, hint: "Print-ready document" },
  csv: { label: "CSV", icon: FileText, hint: "Plain text table" },
  xlsx: { label: "XLSX", icon: FileSpreadsheet, hint: "Excel workbook" },
};

const COLUMN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Spreadsheet column name for a zero-based index (0 → A, 26 → AA).
const columnLetter = (index) => {
  let letter = "";
  let n = index;

  while (n >= 0) {
    letter = COLUMN_LETTERS[n % 26] + letter;
    n = Math.floor(n / 26) - 1;
  }

  return letter;
};

// CSV preview — the exported rows in a plain table, under the document
// header the CSV template carries.
export function CsvPreview({ data }) {
  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">CSV preview</p>

        {data.letterhead?.length > 0 && (
          <div className="export-csv-letterhead">
            {data.letterhead.map((row, rowIndex) => {
              // The template keeps the letterhead in one cell — one row
              // per line. A two-column row (label, value) shows its value.
              const isEmpty = row.every((cell) => !cell);
              const isBlockTitle = row.length > 1 && row[1] === "Content";
              const value = row.length > 1 ? row[1] : row[0];

              return (
                <div
                  key={rowIndex}
                  className={`export-csv-letterhead-row${
                    isEmpty ? " empty" : ""
                  }${isBlockTitle ? " block-title" : ""}`}
                >
                  {isBlockTitle ? (
                    <span>{row[0]}</span>
                  ) : (
                    <span className="export-csv-letterhead-value">{value}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <table className="export-csv-table">
          <thead>
            <tr>
              {data.headers.map((header, index) => (
                <th key={`${header}-${index}`}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 ? (
              <tr>
                <td className="export-table-empty" colSpan={data.headers.length}>
                  No records to display.
                </td>
              </tr>
            ) : (
              data.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// XLSX preview — the workbook's cells in a spreadsheet grid: column
// letters, row numbers, a highlighted header row and one tab per sheet.
export function XlsxPreview({ data }) {
  const [sheetName, setSheetName] = useState(data.sheets[0]?.name);
  const sheet = data.sheets.find((item) => item.name === sheetName) || data.sheets[0];

  if (!sheet) return null;

  const columnCount = sheet.rows.reduce(
    (max, row) => Math.max(max, row?.length ?? 0),
    0
  );
  const startRow = sheet.startRow ?? 1;

  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">XLSX preview</p>

        <table className="export-sheet">
          <thead>
            <tr>
              <th className="export-sheet-corner" />
              {Array.from({ length: columnCount }, (_, index) => (
                <th key={index}>{columnLetter(index)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th scope="row" className="export-sheet-row-head">
                  {startRow + rowIndex}
                </th>
                {Array.from({ length: columnCount }, (_, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={rowIndex === 0 ? "export-sheet-header-cell" : undefined}
                  >
                    {row?.[cellIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="export-sheet-tabs" role="tablist" aria-label="Worksheets">
        {data.sheets.map((item) => (
          <button
            key={item.name}
            type="button"
            role="tab"
            aria-selected={item.name === sheet.name}
            className={`export-sheet-tab${
              item.name === sheet.name ? " active" : ""
            }`}
            onClick={() => setSheetName(item.name)}
          >
            {item.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function PersonalXlsxPreview({ data }) {
  const sheet = data.sheets[0];
  if (!sheet) return null;

  const letterhead = data.visual.logos;
  const headerLines = data.visual.headerText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const { columnCount, letterheadRows } = data.visual.layout;

  return (
    <div className="coe-preview-pane export-preview-pane--fill">
      <div className="export-preview-scroll">
        <p className="export-preview-label">XLSX preview</p>

        <div className="export-template-sheet">
          <div className="export-template-letterhead">
            {letterhead.map((logo, index) => (
              <img
                key={`${logo.side}-${index}`}
                className="export-template-logo"
                src={logo.src}
                alt="Letterhead logo"
                style={{
                  left: `${(logo.column / columnCount) * 100}%`,
                  top: `${(logo.row / letterheadRows) * 100}%`,
                  width: `${((logo.endColumn - logo.column) / columnCount) * 100}%`,
                  height: `${((logo.endRow - logo.row) / letterheadRows) * 100}%`,
                }}
              />
            ))}
            <div className="export-template-heading">
              {headerLines.map((line, index) => (
                <div key={`${line}-${index}`}>{line}</div>
              ))}
            </div>
          </div>

          <div className="export-template-section-title">
            {sheet.rows[0][0]}
          </div>
          <table className="export-template-table">
            <tbody>
              {sheet.rows.slice(1).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// Export preview modal: shows the file the user is about to download,
// in the format they picked.
//
// `buildPdf`       → async () => Blob — the PDF that would be written.
// `buildCsvPreview`→ async () => { headers, rows }
// `buildXlsxPreview`→ async () => { sheets: [{ name, rows, startRow }] }
// `onDownload`     → { pdf, csv, xlsx } — the download handler per format.
export default function ExportPreviewModal({
  title,
  formats = [],
  buildPdf,
  buildCsvPreview,
  buildXlsxPreview,
  onDownload = {},
  onClose,
}) {
  const [format, setFormat] = useState(formats[0] || "pdf");
  const [pdfUrl, setPdfUrl] = useState("");
  const [csvData, setCsvData] = useState(null);
  const [xlsxData, setXlsxData] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

  // Newest preview Blob's URL, revoked when replaced or on close.
  const urlRef = useRef("");

  // Live preview: the picked format decides what is built and shown.
  useEffect(() => {
    let cancelled = false;

    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear the previous format's error when the user switches format
    setPreviewError("");

    (async () => {
      try {
        if (format === "pdf") {
          const blob = await buildPdf();

          if (!blob) {
            throw new Error("No preview data");
          }

          const url = URL.createObjectURL(blob);

          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }

          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;

          setPdfUrl(url);
        } else if (format === "csv") {
          const data = await buildCsvPreview();
          if (cancelled) return;
          setCsvData(data);
        } else {
          const data = await buildXlsxPreview();
          if (cancelled) return;
          setXlsxData(data);
        }
      } catch (error) {
        console.error("Export preview failed:", error);
        if (!cancelled) {
          setPreviewError("Could not load the export preview.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [format, buildPdf, buildCsvPreview, buildXlsxPreview]);

  // Revoke the last preview when the modal unmounts.
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const handleDownload = async () => {
    const handler = onDownload[format];

    if (!handler) return;

    setIsDownloading(true);

    try {
      await handler();
      onClose();
    } catch (error) {
      console.error("Export failed:", error);
      alert("Unable to export. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const current = FORMAT_META[format] || FORMAT_META.pdf;

  return (
    <div className="coe-overlay">
      <div className="coe-modal">
        {/* HEADER */}

        <div className="coe-header">
          <div className="coe-header-content">
            <h2>
              <Download size={18} />
              {title}
            </h2>
          </div>

          <button
            type="button"
            className="coe-close-button"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}

        <div className="coe-body">
          {/* FORMAT PICKER — every field stays as it is in the record; only
              the file format is chosen here. */}

          <div className="coe-form-pane export-format-pane">
            <span className="coe-form-section-title">Export Format</span>

            {formats.map((key) => {
              const meta = FORMAT_META[key];
              const Icon = meta.icon;

              return (
                <button
                  key={key}
                  type="button"
                  className={`export-format-option${
                    format === key ? " active" : ""
                  }`}
                  aria-pressed={format === key}
                  onClick={() => setFormat(key)}
                >
                  <Icon size={16} />
                  <span className="export-format-label">{meta.label}</span>
                  <span className="export-format-hint">{meta.hint}</span>
                </button>
              );
            })}

            <p className="export-preview-note">
              Preview uses the same data and template as the downloaded file.
            </p>
          </div>

          {/* PREVIEW — one view per format */}

          {format === "pdf" ? (
            <div className="coe-preview-pane">
              {pdfUrl ? (
                <iframe
                  key={pdfUrl}
                  className="coe-preview-frame"
                  title="Export PDF preview"
                  src={pdfUrl}
                />
              ) : (
                <p className="coe-preview-status">
                  {previewError || "Generating preview..."}
                </p>
              )}
            </div>
          ) : format === "csv" ? (
            csvData ? (
              <CsvPreview data={csvData} />
            ) : (
              <div className="coe-preview-pane">
                <p className="coe-preview-status">
                  {previewError || "Generating preview..."}
                </p>
              </div>
            )
          ) : xlsxData ? (
            xlsxData.visual ? (
              <PersonalXlsxPreview data={xlsxData} />
            ) : (
              <XlsxPreview data={xlsxData} />
            )
          ) : (
            <div className="coe-preview-pane">
              <p className="coe-preview-status">
                {previewError || "Generating preview..."}
              </p>
            </div>
          )}
        </div>

        {/* FOOTER */}

        <div className="coe-footer">
          <button
            type="button"
            className="coe-btn coe-btn-ghost"
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="button"
            className="coe-btn coe-btn-primary"
            onClick={handleDownload}
            disabled={isDownloading}
          >
            {isDownloading
              ? "Preparing..."
              : `Download ${current.label}`}
          </button>
        </div>
      </div>
    </div>
  );
}
