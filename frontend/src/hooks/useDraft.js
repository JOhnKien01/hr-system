import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDraft, getDraft, saveDraft } from "../utils/drafts";

// Draft auto-save for a form component.
//
//   const draft = useDraft({
//     userEmail, formKey: "employee-add",
//     loadDraftData: () => formDataRef.current,   // current value to store
//     applyDraftData: (data) => setFormData(data), // called on "continue"
//     clearData: () => setFormData(initialFormData), // called on "discard"
//   });
//
// Returns { status, savedAt, hasRestore, restorableFrom, chooseRestore,
// chooseDiscard, scheduleSave, clear }.
//   status: "checking" | "saving" | "saved" | "failed" | "idle"
//   hasRestore: a stored draft is waiting for the user's continue/discard
//   choice. Saving stays suppressed until the choice is made, so typing
//   before choosing can never silently overwrite the stored draft.
const SAVE_DEBOUNCE_MS = 800;
const SAVE_FAILURE_TIMEOUT_MS = 7500;

export function useDraft({ userEmail, formKey, loadDraftData, applyDraftData, clearData, emptyData }) {
  const [status, setStatus] = useState("checking");
  const [savedAt, setSavedAt] = useState(null);
  const [restoreRecord, setRestoreRecord] = useState(null);
  const saveTimerRef = useRef(null);
  // True before the restore question is answered, or once the draft goes
  // away for good (successful submit): both must block scheduleSave.
  const saveSuppressedRef = useRef(true);

  // Load the stored draft once tracking identity is known. An empty
  // identity (signed out) just resolves to no draft.
  useEffect(() => {
    let cancelled = false;
    getDraft(userEmail || "", formKey, emptyData).then((record) => {
      if (cancelled) return;
      if (!userEmail) {
        // Signed out: nothing to offer, nothing may autosave.
        saveSuppressedRef.current = true;
        setRestoreRecord(null);
        setStatus("idle");
      } else if (record) {
        setRestoreRecord(record);
        saveSuppressedRef.current = true;
        setStatus("idle");
      } else {
        saveSuppressedRef.current = false;
        setStatus("idle");
      }
    });
    return () => { cancelled = true; };
  }, [userEmail, formKey, emptyData]);

  // Debounced auto-save on every change. Never throws; storage failures are
  // surfaced through the status pill instead of breaking the form.
  const scheduleSave = useCallback(() => {
    if (!userEmail || saveSuppressedRef.current) return;
    setStatus("saving");
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      // saveDraft removes the stored row when the form has gone blank and
      // returns null, so a cleared form never shows a restore prompt later.
      const record = await saveDraft(userEmail, formKey, loadDraftData(), emptyData);
      if (!record) {
        setStatus("idle");
        setSavedAt(null);
        return;
      }
      setStatus("saved");
      if (record.updatedAt) setSavedAt(record.updatedAt);
    }, SAVE_DEBOUNCE_MS);
  }, [userEmail, formKey, loadDraftData, emptyData]);

  // Leaving/closing right after a keystroke: the debounce would lose the
  // newest edit, so flush on the way out. Browsers may cut the write off
  // regardless — best effort, per "try to save them before closing".
  useEffect(() => {
    const flush = () => {
      if (!userEmail || saveSuppressedRef.current) return;
      clearTimeout(saveTimerRef.current);
      saveDraft(userEmail, formKey, loadDraftData(), emptyData);
    };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [userEmail, formKey, loadDraftData, emptyData]);

  // A save stuck forever must not claim safety: upgrade "saving" to "failed"
  // if nothing resolved in reasonable time.
  useEffect(() => {
    if (status !== "saving") return undefined;
    const timeout = setTimeout(() => {
      setStatus((current) => (current === "saving" ? "failed" : current));
    }, SAVE_FAILURE_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [status]);

  const chooseRestore = useCallback(() => {
    if (!restoreRecord) return;
    applyDraftData(restoreRecord.value);
    saveSuppressedRef.current = false;
    setSavedAt(restoreRecord.updatedAt);
    setRestoreRecord(null);
    setStatus("saved");
  }, [restoreRecord, applyDraftData]);

  const chooseDiscard = useCallback(() => {
    deleteDraft(userEmail, formKey);
    saveSuppressedRef.current = false;
    setRestoreRecord(null);
    setStatus("idle");
    clearData?.();
  }, [userEmail, formKey, clearData]);

  // Successful submit: kill the pending timer and the stored row.
  const clear = useCallback(() => {
    saveSuppressedRef.current = true;
    clearTimeout(saveTimerRef.current);
    setStatus("idle");
    if (userEmail) return deleteDraft(userEmail, formKey);
    return Promise.resolve();
  }, [userEmail, formKey]);

  return {
    status,
    savedAt,
    hasRestore: Boolean(restoreRecord),
    restorableFrom: restoreRecord?.updatedAt || null,
    chooseRestore,
    chooseDiscard,
    scheduleSave,
    clear,
  };
}
