import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bug, Paperclip, X } from "lucide-react";

import { sendBugReport } from "../../api/bugReportApi";
import { showSuccess } from "../../utils/toast";
import { SettingsNotice, SettingsSection } from "./SettingsBlocks";

const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.log,.csv,.doc,.docx,.xlsx";

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export default function BugReportSection() {
  const fileInputRef = useRef(null);
  const subjectRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => subjectRef.current?.focus(), 0);
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) {
        setOpen(false);
        setNotice(null);
        setFileError("");
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, busy]);

  const openModal = () => {
    setNotice(null);
    setFileError("");
    setOpen(true);
  };

  const closeModal = () => {
    if (busy) return;
    setOpen(false);
    setNotice(null);
    setFileError("");
  };

  const handleFilesChosen = (event) => {
    const chosen = Array.from(event.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!chosen.length) return;

    setFileError("");
    const next = [...files];

    for (const file of chosen) {
      if (next.length >= MAX_FILES) {
        setFileError(`You can attach up to ${MAX_FILES} files.`);
        break;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFileError(`${file.name} is larger than 5 MB.`);
        continue;
      }
      const total = next.reduce((sum, item) => sum + item.size, 0) + file.size;
      if (total > MAX_TOTAL_BYTES) {
        setFileError("The attachments are larger than the 10 MB total limit.");
        continue;
      }
      if (next.some((item) => item.name === file.name && item.size === file.size)) {
        continue;
      }
      next.push(file);
    }

    setFiles(next);
  };

  const removeFile = (index) => {
    setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setFileError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setNotice(null);

    const cleanSubject = subject.trim();
    const cleanDescription = description.trim();
    if (!cleanSubject || !cleanDescription) {
      setNotice({ tone: "error", text: "Please fill in the subject and description." });
      return;
    }

    setBusy(true);
    try {
      const attachments = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          type: file.type || "application/octet-stream",
          data: await fileToBase64(file),
        })),
      );

      const result = await sendBugReport({
        subject: cleanSubject,
        description: cleanDescription,
        page: `${window.location.pathname}${window.location.search}`,
        attachments,
      });

      setSubject("");
      setDescription("");
      setFiles([]);
      setFileError("");
      setOpen(false);
      showSuccess(result?.message || "Bug report sent. Thank you.");
    } catch (error) {
      setNotice({
        tone: "error",
        text: error?.message || "Could not send the bug report. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SettingsSection
        icon={<Bug size={16} />}
        title="Report a Bug"
        description="Send a problem report to the DOTr HRIS team. Add text and, if needed, screenshots or files."
      >
        <div className="bug-report-launch">
          <button type="button" className="settings-save-btn" onClick={openModal}>
            <Bug size={15} />
            Report a bug
          </button>
        </div>
      </SettingsSection>

      {open && createPortal(
        <div
          className="bug-report-overlay"
          onMouseDown={closeModal}
        >
          <div
            className="bug-report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bug-report-modal-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="bug-report-modal-head">
              <span className="bug-report-modal-icon" aria-hidden="true">
                <Bug size={18} />
              </span>
              <div className="bug-report-modal-heading">
                <h3 id="bug-report-modal-title" className="bug-report-modal-title">
                  Report a Bug
                </h3>
                <p className="bug-report-modal-desc">
                  Send a problem report to the DOTr HRIS team.
                </p>
              </div>
              <button
                type="button"
                className="bug-report-modal-close"
                onClick={closeModal}
                disabled={busy}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form className="settings-field-grid" onSubmit={handleSubmit}>
              <div className="settings-field settings-field--full">
                <label className="settings-field-label" htmlFor="bug-report-subject">
                  Subject
                </label>
                <input
                  ref={subjectRef}
                  id="bug-report-subject"
                  type="text"
                  className="settings-input"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={150}
                  placeholder="Short summary of the problem"
                  disabled={busy}
                  required
                />
              </div>

              <div className="settings-field settings-field--full">
                <label className="settings-field-label" htmlFor="bug-report-description">
                  Description
                </label>
                <textarea
                  id="bug-report-description"
                  className="settings-input settings-textarea"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={5000}
                  rows={5}
                  placeholder="What happened? Include the steps to reproduce it if you can."
                  disabled={busy}
                  required
                />
                <p className="settings-field-hint">
                  The report will also include your name, email, app version, and current page.
                  Do not include passwords or other secrets.
                </p>
              </div>

              <div className="settings-field settings-field--full">
                <label className="settings-field-label" htmlFor="bug-report-files">
                  Attachments (optional)
                </label>
                <div className="bug-report-upload">
                  <input
                    ref={fileInputRef}
                    id="bug-report-files"
                    type="file"
                    className="bug-report-file-input"
                    accept={ACCEPT}
                    multiple
                    onChange={handleFilesChosen}
                    disabled={busy}
                  />
                  <label htmlFor="bug-report-files" className="settings-save-btn settings-save-btn--ghost">
                    <Paperclip size={15} />
                    Choose files
                  </label>
                  <span className="settings-field-hint">
                    Up to {MAX_FILES} files, 5 MB each, 10 MB total. PNG, JPG, WEBP, GIF, PDF, TXT, LOG, CSV, DOC, DOCX, XLSX.
                  </span>
                </div>

                {files.length > 0 && (
                  <ul className="bug-report-file-list">
                    {files.map((file, index) => (
                      <li key={`${file.name}-${file.size}-${index}`}>
                        <span className="bug-report-file-name">
                          {file.name} <span className="bug-report-file-size">({formatSize(file.size)})</span>
                        </span>
                        <button
                          type="button"
                          className="bug-report-file-remove"
                          onClick={() => removeFile(index)}
                          aria-label={`Remove ${file.name}`}
                          disabled={busy}
                        >
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {fileError && <SettingsNotice tone="error">{fileError}</SettingsNotice>}
              </div>

              {notice && (
                <div className="settings-field settings-field--full">
                  <SettingsNotice tone={notice.tone}>{notice.text}</SettingsNotice>
                </div>
              )}

              <div className="settings-field settings-field--full">
                <div className="bug-report-modal-actions">
                  <button
                    type="button"
                    className="settings-save-btn settings-save-btn--ghost"
                    onClick={closeModal}
                    disabled={busy}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="settings-save-btn"
                    disabled={busy || !subject.trim() || !description.trim()}
                  >
                    {busy ? "Sending…" : "Send bug report"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
