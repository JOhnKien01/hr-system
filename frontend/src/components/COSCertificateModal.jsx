import { useEffect, useRef, useState } from "react";
import { Award, CalendarDays, X } from "lucide-react";

import {
  buildCOS,
  cosFileName,
  downloadCOS,
  createCOSValues,
} from "../utils/generateCOS";
import { properCaseName } from "../utils/generateCOE";
import {
  blobToBase64,
  createCertificateRecord,
  createRequestKey,
} from "../api/auditHistoryApi";
import { createSubmitLock } from "../utils/submitLock";
import { showError } from "../utils/toast";
import SelectDropdown from "./SelectDropdown";

import "../styles/components/CertificateModal.css";

// Civil-title choices — selected by the HR officer, never inferred.
const NAME_PREFIXES = ["Mr.", "Mrs.", "Ms."];

// The two contract types the record can carry.
const CONTRACT_TYPES = ["Contract of Service", "Job Order"];

// Fields prefilled from the contract record (still editable — the HR
// officer corrects the certificate, never the record itself).
const RECORD_FIELDS = [
  { key: "fullName", label: "Full Name" },
  { key: "position", label: "Present Position" },
];

export default function COSCertificateModal({ employeeId, initialValues, onClose }) {
  const [values, setValues] = useState(() => {
    const base = createCOSValues(initialValues);

    return {
      ...base,
      namePrefix: base.namePrefix || "Ms.",
      // Title-cased ONCE for display — never on keystroke, and the stored
      // record never changes.
      fullName: properCaseName(base.fullName),
      position: properCaseName(base.position),
    };
  });
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

  // Newest preview Blob's URL, revoked when replaced or on close.
  const urlRef = useRef("");

  // One generation at a time, plus one idempotency key per modal session so
  // a retried submit cannot create a duplicate history row.
  const submitLock = useRef(createSubmitLock()).current;
  const requestKey = useRef(createRequestKey("cos")).current;
  const signatoryPositionRef = useRef(null);

  // Live preview: rebuild the PDF when the form changes (debounced).
  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const blob = await buildCOS(values);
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
    setValues((previous) => ({ ...previous, [key]: event.target.value }));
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

  const handleDownload = async () => {
    if (!submitLock.start()) return;

    setIsDownloading(true);

    let blob;

    try {
      blob = await buildCOS(values);
    } catch (error) {
      console.error("COS generation failed:", error);
      showError("Could not generate the Certificate of Service. Please try again.", {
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

      // The exact PDF is stored first; the history row and the download only
      // follow once that succeeds.
      await createCertificateRecord(employeeId, {
        certificateType: "Certificate of Service",
        fileFormat: "PDF",
        fileName: cosFileName(values.fullName),
        requestKey,
        fileBase64: await blobToBase64(blob),
        metadata: {
          namePrefix: values.namePrefix,
          position: values.position,
          contractType: values.contractType,
          engagementDate: values.engagementDate,
          separationDate: values.separationDate,
          issuedDate: values.issuedDate,
          signatoryName: values.signatoryName,
          signatoryPosition: values.signatoryPosition,
        },
      });

      downloadCOS(blob, values.fullName);
      onClose();
    } catch (error) {
      console.error("COS save failed:", error);
      showError(
        "Could not save the Certificate of Service to Certificate History. Please try again.",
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
              Generate Certificate of Service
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
            <span className="coe-form-section-title">Contract Details</span>

            <SelectDropdown
              id="cos-namePrefix"
              label="Honorifics / Title"
              value={values.namePrefix}
              options={NAME_PREFIXES}
              onChange={(prefix) => {
                setValues((previous) => ({ ...previous, namePrefix: prefix }));
                setPreviewError("");
              }}
            />

            {RECORD_FIELDS.map((field) => (
              <div className="coe-field" key={field.key}>
                <label htmlFor={`cos-${field.key}`}>{field.label}</label>
                <input
                  id={`cos-${field.key}`}
                  type="text"
                  value={values[field.key]}
                  onChange={handleChange(field.key)}
                />
              </div>
            ))}

            <SelectDropdown
              id="cos-contractType"
              label="Contract Type"
              value={values.contractType}
              options={CONTRACT_TYPES}
              onChange={(contractType) => {
                setValues((previous) => ({ ...previous, contractType }));
                setPreviewError("");
              }}
            />

            <span className="coe-form-section-title">Period & Issuance</span>

            <div className="coe-field">
              <label htmlFor="cos-engagementDate">Date Hired</label>
              <div className="coe-date-wrap">
                <input
                  id="cos-engagementDate"
                  type="date"
                  value={values.engagementDate}
                  onChange={handleChange("engagementDate")}
                />
                <CalendarDays size={16} className="coe-date-icon" />
              </div>
            </div>

            <div className="coe-field">
              <label htmlFor="cos-separationDate">
                Date of Separation (blank = present)
              </label>
              <div className="coe-date-wrap">
                <input
                  id="cos-separationDate"
                  type="date"
                  value={values.separationDate}
                  onChange={handleChange("separationDate")}
                />
                <CalendarDays size={16} className="coe-date-icon" />
              </div>
            </div>

            <div className="coe-field">
              <label htmlFor="cos-issuedDate">Date of Issuance</label>
              <div className="coe-date-wrap">
                <input
                  id="cos-issuedDate"
                  type="date"
                  value={values.issuedDate}
                  onChange={handleChange("issuedDate")}
                />
                <CalendarDays size={16} className="coe-date-icon" />
              </div>
            </div>

            <span className="coe-form-section-title">Signatory</span>

            <div className="coe-field">
              <label htmlFor="cos-signatoryName">
                Chief / Authorized Signatory Name
              </label>
              <input
                id="cos-signatoryName"
                type="text"
                value={values.signatoryName}
                onChange={handleChange("signatoryName")}
              />
            </div>

            <div className="coe-field">
              <label htmlFor="cos-signatoryPosition">
                Signatory Position / Title
              </label>
              <textarea
                id="cos-signatoryPosition"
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
                title="Certificate of Service PDF preview"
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
