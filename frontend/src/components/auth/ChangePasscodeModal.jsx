import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, Circle, Loader, LockKeyhole, ShieldCheck } from "lucide-react";

import PinInput from "./PinInput";
import SecurityPasscodeField from "./SecurityPasscodeField";
import { useSecurityPasscode } from "../../context/SecurityPasscodeContext";
import useLockoutCountdown from "../../hooks/useLockoutCountdown";
import {
  securityPasscodeChecks,
  validateSecurityPasscodeConfirmation,
} from "../../utils/securityPasscode";
import { createSubmitLock } from "../../utils/submitLock";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/components/SecurityPasscode.css";

// Choose lock type → verify the current passcode → set the new one → success.
// Verification is its own step: the new/confirm fields are not mounted until
// the server has accepted the current passcode. The type is then sent with the
// new hash in a single PUT, so nothing changes until that save succeeds.
const TYPE_OPTIONS = [
  { value: "pin", label: "6-digit PIN", hint: "Six numbers." },
  { value: "alphanumeric", label: "Alphanumeric", hint: "8–32 letters and numbers." },
];

const labelFor = (type) => (type === "pin" ? "PIN" : "Application Lock Passcode");

export default function ChangePasscodeModal({ open, passcodeType, onCancel, onSuccess }) {
  const { verifyPasscode, changePasscode, lockoutUntil } = useSecurityPasscode();
  const lockout = useLockoutCountdown(lockoutUntil);
  const [step, setStep] = useState("type");
  const [selectedType, setSelectedType] = useState(passcodeType);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const currentInputRef = useRef(null);
  const newInputRef = useRef(null);
  // The verified plaintext is needed only for the final PUT. Keep it out of
  // React state and drop it on back/cancel/save so it lives as briefly as
  // possible; the new/confirm inputs are never pre-filled from it.
  const verifiedPasscodeRef = useRef("");
  const submitLock = useRef(createSubmitLock()).current;
  const prevOpenRef = useRef(open);

  // Start clean on every open; a cancelled or failed attempt never leaks into
  // the next one.
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      setStep("type");
      setSelectedType(passcodeType);
      setCurrent("");
      setNext("");
      setConfirm("");
      setError("");
      setBusy(false);
      verifiedPasscodeRef.current = "";
    }
  }, [open, passcodeType]);

  useEffect(() => {
    if (!open || (step !== "verify" && step !== "new")) return undefined;
    const ref = step === "verify" ? currentInputRef : newInputRef;
    const timer = setTimeout(() => ref.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open, step]);

  const finish = useCallback(
    () => onSuccess?.("Application lock passcode changed successfully."),
    [onSuccess],
  );

  const clearValues = useCallback(() => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setError("");
    setBusy(false);
    verifiedPasscodeRef.current = "";
  }, []);

  const close = useCallback(() => {
    clearValues();
    onCancel?.();
  }, [clearValues, onCancel]);

  const dismiss = () => {
    if (step === "success") finish();
    else close();
  };

  useEffect(() => {
    if (!open || busy) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (step === "success") finish();
        else close();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, step, finish, close]);

  if (!open) return null;

  const handleVerify = async (event) => {
    event.preventDefault();
    if (busy || lockout.locked) return;
    setError("");
    if (!current) {
      setError(`Enter your current ${labelFor(passcodeType)}.`);
      currentInputRef.current?.focus();
      return;
    }
    if (!submitLock.start()) return;

    setBusy(true);
    let result;
    try {
      result = await verifyPasscode(current);
    } catch (err) {
      submitLock.finish();
      setBusy(false);
      setError(err?.message || "Could not verify your Security Passcode.");
      return;
    }
    submitLock.finish();
    setBusy(false);

    if (!result.ok) {
      setError(result.locked
        ? "Too many incorrect attempts. Try again after the lockout ends."
        : `Incorrect ${labelFor(passcodeType)}.`);
      setCurrent("");
      currentInputRef.current?.focus();
      return;
    }

    verifiedPasscodeRef.current = current;
    setCurrent("");
    setStep("new");
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");

    const validationError = validateSecurityPasscodeConfirmation(next, confirm, selectedType);
    if (validationError) {
      setError(validationError);
      return;
    }
    const currentPasscode = verifiedPasscodeRef.current;
    if (!currentPasscode) {
      setError("Verify your current application lock passcode before saving.");
      setStep("verify");
      return;
    }
    if (!submitLock.start()) return;

    setBusy(true);
    const result = await changePasscode(currentPasscode, next, selectedType);
    setBusy(false);
    submitLock.finish();

    if (!result.ok) {
      setError(result.message);
      if (result.field === "current") {
        verifiedPasscodeRef.current = "";
        setCurrent("");
        setStep("verify");
      }
      return;
    }

    clearValues();
    setStep("success");
  };

  const goBack = () => {
    verifiedPasscodeRef.current = "";
    setCurrent("");
    setNext("");
    setConfirm("");
    setError("");
    setStep("verify");
  };

  // The current value was created under the saved type (a 6-digit PinInput
  // cannot hold an alphanumeric passcode); new/confirm use the chosen type.
  const passcodeField = ({ id, label, value, onChange, type, inputRef, errorText, autoFocus }) => {
    if (type === "pin") {
      return (
        <PinInput
          id={id}
          label={label}
          value={value}
          onChange={onChange}
          disabled={busy || lockout.locked}
          error={errorText}
          autoFocus={autoFocus}
        />
      );
    }
    return (
      <SecurityPasscodeField
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        disabled={busy || lockout.locked}
        inputRef={inputRef}
        error={errorText}
      />
    );
  };

  const selectedLabel = TYPE_OPTIONS.find((option) => option.value === selectedType)?.label;
  const requirementChecks = securityPasscodeChecks(next, selectedType);
  const confirmationMet = next.length > 0 && next === confirm;

  return createPortal(
    <div
      className="confirm-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) dismiss();
      }}
    >
      <div
        className="confirm-modal change-passcode-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-passcode-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-heading">
          <span className="confirm-icon neutral">
            <LockKeyhole size={18} />
          </span>
          <h3 id="change-passcode-title" className="confirm-title">Change Application Lock Passcode</h3>
        </div>

        {step === "type" && (
          <form onSubmit={(event) => { event.preventDefault(); setStep("verify"); }}>
            <p className="confirm-message">
              Choose a lock type.
            </p>

            <fieldset className="change-passcode-types">
              <legend className="change-passcode-legend">Lock type</legend>
              {TYPE_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`change-passcode-type-option${selectedType === option.value ? " is-selected" : ""}`}
                  htmlFor={`change-passcode-type-${option.value}`}
                >
                  <input
                    id={`change-passcode-type-${option.value}`}
                    type="radio"
                    name="change-passcode-type"
                    value={option.value}
                    checked={selectedType === option.value}
                    onChange={() => setSelectedType(option.value)}
                  />
                  <span className="change-passcode-type-text">
                    <span className="change-passcode-type-name">{option.label}</span>
                    <span className="change-passcode-type-hint">{option.hint}</span>
                  </span>
                  {passcodeType === option.value && (
                    <span className="change-passcode-current-badge">Currently active</span>
                  )}
                </label>
              ))}
            </fieldset>

            <div className="confirm-actions">
              <button type="button" className="confirm-cancel-btn" onClick={close}>Cancel</button>
              <button type="submit" className="confirm-primary-btn">Continue</button>
            </div>
          </form>
        )}

        {step === "verify" && (
          <form onSubmit={handleVerify} noValidate>
            <p className="confirm-message">
              Enter your current {labelFor(passcodeType)}.
            </p>

            {lockout.locked && (
              <p className="settings-security-inline-error" role="alert">{lockout.message}</p>
            )}

            <div className="change-passcode-fields">
              {passcodeField({
                id: "change-passcode-current",
                label: `Current ${labelFor(passcodeType)}`,
                value: current,
                onChange: (value) => { setCurrent(value); setError(""); },
                type: passcodeType,
                inputRef: currentInputRef,
                errorText: error,
                autoFocus: true,
              })}
            </div>

            <div className="confirm-actions">
              <button type="button" className="confirm-cancel-btn" onClick={close} disabled={busy}>Cancel</button>
              <button
                type="submit"
                className="confirm-primary-btn"
                disabled={busy || !current || lockout.locked}
              >
                {busy ? (
                  <>
                    <Loader size={14} className="security-passcode-spin" />
                    Verifying…
                  </>
                ) : (
                  "Continue"
                )}
              </button>
            </div>
          </form>
        )}

        {step === "new" && (
          <form onSubmit={handleSave} noValidate>
            <p className="confirm-message">
              Set a new {labelFor(selectedType)} for your application lock. Lock type: {selectedLabel}.
            </p>

            {error && <p className="settings-security-inline-error" role="alert">{error}</p>}

            <div className="change-passcode-fields">
              {passcodeField({
                id: "change-passcode-new",
                label: `New ${labelFor(selectedType)}`,
                value: next,
                onChange: (value) => { setNext(value); setError(""); },
                type: selectedType,
                inputRef: newInputRef,
                autoFocus: true,
              })}
              {passcodeField({
                id: "change-passcode-confirm",
                label: `Confirm New ${labelFor(selectedType)}`,
                value: confirm,
                onChange: (value) => { setConfirm(value); setError(""); },
                type: selectedType,
              })}
            </div>

            <ul className="security-passcode-requirements" aria-label="New application lock passcode requirements">
              {requirementChecks.map((item) => (
                <li key={item.label} className={item.met ? "is-met" : ""}>
                  {item.met ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
                  <span>{item.label}</span>
                </li>
              ))}
              <li className={confirmationMet ? "is-met" : ""}>
                {confirmationMet ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
                <span>Confirm matches</span>
              </li>
            </ul>

            <div className="confirm-actions change-passcode-actions">
              <button
                type="button"
                className="confirm-cancel-btn"
                onClick={goBack}
                disabled={busy}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back
              </button>
              <button type="button" className="confirm-cancel-btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button
                type="submit"
                className="confirm-primary-btn"
                disabled={busy || !next || !confirm}
              >
                {busy ? (
                  <>
                    <Loader size={14} className="security-passcode-spin" />
                    Saving…
                  </>
                ) : (
                  "Save Application Lock Passcode"
                )}
              </button>
            </div>
          </form>
        )}

        {step === "success" && (
          <div>
            <div className="change-passcode-success">
              <span className="change-passcode-success-icon" aria-hidden="true">
                <ShieldCheck size={22} />
              </span>
              <h4>Application lock passcode changed</h4>
              <p>Your new {labelFor(selectedType)} is active.</p>
            </div>
            <div className="confirm-actions">
              <button type="button" className="confirm-primary-btn" onClick={finish}>Done</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
