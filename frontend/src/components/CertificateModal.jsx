import { useEffect, useRef, useState } from "react";
import { Award, CalendarDays, X } from "lucide-react";
import {
  buildCOE,
  downloadCOE,
  coeFileName,
  createCertificateValues,
  properCaseName,
  formatThousands,
} from "../utils/generateCOE";
import {
  blobToBase64,
  createCertificateRecord,
  createRequestKey,
} from "../api/auditHistoryApi";
import { createSubmitLock } from "../utils/submitLock";
import { showError } from "../utils/toast";
import SelectDropdown from "./SelectDropdown";

import "../styles/components/CertificateModal.css";

// Fields prefilled from the employee's records (still editable — the HR
// officer corrects the certificate, never the profile itself).
const EMPLOYEE_FIELDS = [
  { key: "fullName", label: "Full Name" },
  { key: "position", label: "Present Position" },
  { key: "salaryGrade", label: "Salary Grade" },
];

// Certificate-specific fields: prefilled with the certificate's defaults,
// every value editable before the PDF is generated.
const CERTIFICATE_FIELDS = [
  { key: "basicSalary", label: "Basic Salary", placeholder: "" },
  { key: "rata", label: "RATA" },
  // Plain amount only — the "Php " prefix is added at render time,
  // same as Basic Salary.
  { key: "pera", label: "PERA", placeholder: "" },
  { key: "employmentStatus", label: "Employment Status" },
];

// Civil-title choices — selected by the HR officer, never inferred.
const NAME_PREFIXES = ["Mr.", "Mrs.", "Ms."];

export default function CertificateModal({
  employeeId,
  initialValues,
  onClose,
  onGenerated = null,
}) {
  const [values, setValues] = useState(() => {
    const base = createCertificateValues(initialValues);
    // The page preselects the title from the sex record; this fallback only
    // covers blank/missing data so the select never shows an empty value.
    const namePrefix = base.namePrefix || "Ms.";
    return {
      ...base,
      namePrefix,
      // Uppercase-stored values title-case ONCE for display — never on
      // keystroke, so typing stays natural and the DB record never changes.
      // Each mirrors exactly what buildCOE draws, so input = PDF.
      position: properCaseName(base.position),
      fullName: properCaseName(base.fullName),
      // Surname only — the civil title is added at PDF render time
      // (formatRequesterName), never shown in the input box.
      requester: properCaseName(base.requester),
    };
  });
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

  // Newest preview Blob's URL, revoked when replaced or on close.
  const urlRef = useRef("");

  // One request at a time, and one idempotency key per modal session: a
  // second click cannot start another generation, and a retried submit cannot
  // create a duplicate history row.
  const submitLock = useRef(createSubmitLock()).current;
  const requestKey = useRef(createRequestKey("coe")).current;
  const signatoryPositionRef = useRef(null);

  // Live preview: rebuild the PDF when the form changes (debounced, since
  // pdf-lib regenerates fast for this single-page template).
  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const blob = await buildCOE(values);
        const url = URL.createObjectURL(blob);

        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }

        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;

        setPreviewError("");
        setPreviewUrl(url);
      } catch {
        if (!cancelled) {
          setPreviewError(
            "Could not load the PDF preview. The template file may be unreachable."
          );
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [values]);

  // Revoke the last preview when the modal unmounts.
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const handleChange = (key) => (event) => {
    // Basic salary: live thousands separators with decimals preserved
    // ("45000.5" → "45,000.5"). Digits, commas and ONE dot only, so
    // re-typing never fights the formatting.
    const value =
      key === "basicSalary"
        ? formatThousands(
            event.target.value
              .replace(/[^\d.,]/g, "")
              .replace(/(\..*)\./g, "$1")
          )
        : event.target.value;

    setValues((previous) => ({ ...previous, [key]: value }));
    setPreviewError("");
  };

  // Long signatory titles wrap, so grow the field with its content instead of
  // clipping it. Re-run on value changes and on resize, when wrapping shifts.
  useEffect(() => {
    const field = signatoryPositionRef.current;
    if (!field) return;

    const resize = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
    };

    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [values.signatoryPosition]);

  const selectPrefix = (prefix) => {
    setValues((previous) => ({ ...previous, namePrefix: prefix }));
    setPreviewError("");
  };

  const handleDownload = async () => {
    if (!submitLock.start()) return;

    setIsDownloading(true);

    let blob;

    try {
      // Build a fresh Blob from the current form values — the preview URL
      // is revoked on close, so never hand it to the download link.
      blob = await buildCOE(values);
    } catch (error) {
      console.error("COE generation failed:", error);
      showError("Could not generate the Certificate of Employment. Please try again.", {
        key: "certificate",
      });
      setIsDownloading(false);
      submitLock.finish();
      return;
    }

    try {
      if (!employeeId) {
        throw new Error("Employee information is missing.");
      }

      // The history row is created only after the exact PDF has been stored
      // on the server. The download starts once that succeeds, so a generated
      // certificate is never left without its audit record.
      await createCertificateRecord(employeeId, {
        certificateType: "Certificate of Employment",
        fileFormat: "PDF",
        fileName: coeFileName(values.fullName),
        requestKey,
        fileBase64: await blobToBase64(blob),
        metadata: {
          namePrefix: values.namePrefix,
          position: values.position,
          salaryGrade: values.salaryGrade,
          basicSalary: values.basicSalary,
          rata: values.rata,
          pera: values.pera,
          employmentStatus: values.employmentStatus,
          employmentPeriod: values.employmentPeriod,
          requester: values.requester,
          issuedDate: values.issuedDate,
          signatoryName: values.signatoryName,
          signatoryPosition: values.signatoryPosition,
        },
      });

      onGenerated?.();
      downloadCOE(blob, values.fullName);
      onClose();
    } catch (error) {
      console.error("COE save failed:", error);
      showError(
        "Could not save the Certificate of Employment to Certificate History. Please try again.",
        { key: "certificate" },
      );
    } finally {
      setIsDownloading(false);
      submitLock.finish();
    }
  };

  return (
    // Fixed Light Mode: the export dialog never follows a dark app theme.
    <div className="coe-overlay force-light-theme">
      <div className="coe-modal">
        {/* HEADER */}

        <div className="coe-header">
          <div className="coe-header-content">
            <h2>
              <Award size={18} />
              Generate Certificate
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
          {/* FORM — every field editable before printing */}

          <form className="coe-form-pane" onSubmit={(e) => e.preventDefault()}>
            <span className="coe-form-section-title">Employee Details</span>

            <SelectDropdown
              id="coe-namePrefix"
              label="Honorifics / Title"
              value={values.namePrefix}
              options={NAME_PREFIXES}
              onChange={selectPrefix}
            />

            {EMPLOYEE_FIELDS.map((field) => (
              <div className="coe-field" key={field.key}>
                <label htmlFor={`coe-${field.key}`}>{field.label}</label>
                <input
                  id={`coe-${field.key}`}
                  type="text"
                  value={values[field.key]}
                  onChange={handleChange(field.key)}
                />
              </div>
            ))}

            <span className="coe-form-section-title">Certificate Details</span>

            {CERTIFICATE_FIELDS.map((field) => (
              <div className="coe-field" key={field.key}>
                <label htmlFor={`coe-${field.key}`}>{field.label}</label>
                <input
                  id={`coe-${field.key}`}
                  type="text"
                  placeholder={field.placeholder}
                  value={values[field.key]}
                  onChange={handleChange(field.key)}
                />
              </div>
            ))}

            <div className="coe-field">
              <label htmlFor="coe-employmentPeriod">Employment Period</label>
              <input
                id="coe-employmentPeriod"
                type="text"
                placeholder="e.g. January 1, 2024 to Present"
                value={values.employmentPeriod}
                onChange={handleChange("employmentPeriod")}
              />
            </div>

            <div className="coe-field">
              <label htmlFor="coe-requester">Requested By</label>
              <input
                id="coe-requester"
                type="text"
                placeholder="Surname of requester"
                value={values.requester}
                onChange={handleChange("requester")}
              />
            </div>

            <div className="coe-field">
              <label htmlFor="coe-issuedDate">Date of Issuance</label>
              {/* Native date input (segment typing preserved) dressed as a
                  plain modal field: hidden default indicator, own icon. */}
              <div className="coe-date-wrap">
                <input
                  id="coe-issuedDate"
                  type="date"
                  value={values.issuedDate}
                  onChange={handleChange("issuedDate")}
                />
                <CalendarDays size={16} className="coe-date-icon" />
              </div>
            </div>

            <div className="coe-field">
              <label htmlFor="coe-signatoryName">
                Chief / Authorized Signatory Name
              </label>
              <input
                id="coe-signatoryName"
                type="text"
                value={values.signatoryName}
                onChange={handleChange("signatoryName")}
              />
            </div>

            <div className="coe-field">
              <label htmlFor="coe-signatoryPosition">
                Signatory Position / Title
              </label>
              <textarea
                id="coe-signatoryPosition"
                ref={signatoryPositionRef}
                className="signatory-position-input"
                value={values.signatoryPosition}
                onChange={handleChange("signatoryPosition")}
              />
            </div>
          </form>

          {/* PREVIEW */}

          <div className="coe-preview-pane">
            {previewUrl ? (
              <iframe
                key={previewUrl}
                className="coe-preview-frame"
                title="Certificate PDF preview"
                src={previewUrl}
              />
            ) : (
              <p className="coe-preview-status">
                {previewError || "Generating preview..."}
              </p>
            )}
          </div>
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
            {isDownloading ? "Preparing..." : "Download PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}
