import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RotateCcw } from "lucide-react";

import { dismissRestorePrompt, getRestorePromptState } from "../../api/backupApi";
import { useAccount } from "../../context/account";
import "../../styles/components/ConfirmDialog.css";

const BACKUP_PAGE = "/settings/backup-recovery";

// One-time prompt for a new installation. A fresh database has no personnel,
// so the first administrator is asked once whether to restore saved data
// (a local backup file or a Google Drive backup) or to start fresh. It shows
// on every app start until one of the two choices is made; "Start fresh" is
// stored in app_state by the backend so the prompt does not return. Opening
// the Backup & Restore page does not store anything: if the restore is not
// done, the next launch asks again. Non-admins never see the prompt, and the
// backup API is admin-only anyway.
export default function RestorePromptDialog() {
  const { account } = useAccount();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const startFreshRef = useRef(null);
  const isAdmin = account?.role === "admin";

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    getRestorePromptState()
      .then((state) => {
        if (active && state?.showPrompt) setOpen(true);
      })
      .catch(() => {
        // The prompt is optional; a failed check is not worth a message.
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!open) return undefined;
    startFreshRef.current?.focus?.();
    return undefined;
  }, [open]);

  const handleStartFresh = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await dismissRestorePrompt();
      setOpen(false);
    } catch (err) {
      setError(err?.message || "Could not save your choice. Try again.");
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const handleRestore = useCallback(() => {
    if (busy) return;
    setOpen(false);
    navigate(BACKUP_PAGE);
  }, [busy, navigate]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) handleRestore();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, handleRestore]);

  if (!open) return null;

  return createPortal(
    <div className="confirm-overlay force-light-theme" onMouseDown={handleStartFresh}>
      <div
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="restore-prompt-title"
        aria-describedby="restore-prompt-message"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-heading">
          <span className="confirm-icon neutral">
            <RotateCcw size={18} />
          </span>
          <h3 id="restore-prompt-title" className="confirm-title">
            Restore saved data?
          </h3>
        </div>

        <p id="restore-prompt-message" className="confirm-message">
          This installation has a new, empty database. If you have a backup of
          your previous data, you can restore it now. If this is a new office
          setup, choose Start fresh.
        </p>

        {error && (
          <p className="confirm-message" role="alert" style={{ color: "var(--danger-color)" }}>
            {error}
          </p>
        )}

        <div className="confirm-actions">
          <button
            ref={startFreshRef}
            type="button"
            className="confirm-cancel-btn"
            onClick={handleStartFresh}
            disabled={busy}
          >
            {busy ? "Saving…" : "Start fresh"}
          </button>
          <button
            type="button"
            className="confirm-primary-btn"
            onClick={handleRestore}
            disabled={busy}
          >
            Restore from backup
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
