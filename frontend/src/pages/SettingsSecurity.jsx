import { useState } from "react";
import {
  Eye,
  EyeOff,
  Lock,
  LockKeyhole,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";

import SaveButton from "../components/SaveButton";
import AccountSecurity from "../components/AccountSecurity";
import PinInput from "../components/PinInput";

import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import {
  securityPasscodeChecks,
  validateSecurityPasscodeConfirmation,
} from "../utils/securityPasscode";

import "../styles/pages/Settings.css";
import "../styles/components/SecurityPasscode.css";

const QUICK_AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];
const MAX_AUTO_LOCK_MINUTES = 120;

function PasscodeField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  disabled = false,
}) {
  return (
    <div className="security-passcode-field">
      <label htmlFor={id}>{label}</label>
      <div className="security-passcode-input-group">
        <Lock size={16} aria-hidden="true" className="security-passcode-input-icon" />
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          className="security-passcode-input"
          value={value}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="security-passcode-toggle"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
          onClick={onToggle}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export default function SettingsSecurity() {
  const {
    hasPasscode,
    changePasscode,
    automaticLockEnabled,
    automaticLockMinutes,
    passcodeType,
    savePasscodeType,
    setPasscodeTypeLocal,
    saveAutomaticLockSettings,
    lock,
  } = useSecurityPasscode();

  const [editing, setEditing] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [success, setSuccess] = useState("");
  // A null draft means "follow the saved settings". The page is mounted before
  // the passcode provider finishes loading, so drafts initialized once from the
  // defaults would stay stale and overwrite the real saved values. Deriving
  // them from context keeps the form correct after loading and after saving,
  // while a non-null draft preserves unsaved edits.
  const [lockDraft, setLockDraft] = useState(null);
  const [customMinutesDraft, setCustomMinutesDraft] = useState(null);
  const [lockSaveFailed, setLockSaveFailed] = useState(false);
  const [lockSaving, setLockSaving] = useState(false);
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [passcodeTypeDraft, setPasscodeTypeDraft] = useState(null);
  const [typeSaving, setTypeSaving] = useState(false);
  const [typeSaveFailed, setTypeSaveFailed] = useState(false);
  const [typeConfirmOpen, setTypeConfirmOpen] = useState(false);
  const passcodeTypeValue = passcodeTypeDraft ?? passcodeType;
  const lockEnabledDraft = lockDraft?.enabled ?? automaticLockEnabled;
  const lockMinutesDraft = lockDraft?.minutes ?? automaticLockMinutes;
  const customMinutes = customMinutesDraft ?? String(lockMinutesDraft);
  const isAutomaticLockDirty =
    lockEnabledDraft !== automaticLockEnabled || lockMinutesDraft !== automaticLockMinutes;



  const handleSavePasscodeType = async () => {
    if (typeSaving) return;
    if (passcodeTypeValue === passcodeType) return;
    if (!hasPasscode) {
      // No passcode yet — just save the type preference.
      setTypeSaving(true);
      const saved = await savePasscodeType(passcodeTypeValue);
      setTypeSaving(false);
      if (saved) setPasscodeTypeDraft(null);
      return;
    }
    // Open the change form so the user sets a new passcode of the new type.
    // Cancel reverts everything.
    setEditing(true);
    setPasscodeTypeDraft(passcodeTypeValue);
    setSuccess("");
    setFormError("");
    setFieldError("");
  };

  const handleCancelPasscodeType = () => {
    setPasscodeTypeDraft(null);
    setTypeSaveFailed(false);
  };

  const resetForm = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setFormError("");
    setFieldError("");
    setShowCurrent(false);
    setShowNext(false);
    setShowConfirm(false);
  };

  const handleChange = async (event) => {
    event.preventDefault();
    if (passcodeSaving) return;
    setFormError("");
    setFieldError("");
    setSuccess("");

    if (!current) {
      setFormError("Current Security Passcode is required.");
      return;
    }

    const activeType = passcodeTypeDraft || passcodeType;
    const validationError = validateSecurityPasscodeConfirmation(next, confirm, activeType);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setPasscodeSaving(true);
    const result = await changePasscode(current, next, activeType);
    setPasscodeSaving(false);

    if (!result.ok) {
      setFormError(result.message);
      if (result.field === "current") setFieldError("current");
      return;
    }

    resetForm();
    if (passcodeTypeDraft) {
      // Type was changed along with the passcode; sync the context (passcode
      // already updated by changePasscode, so don't clear it).
      setPasscodeTypeLocal(passcodeTypeDraft);
      setPasscodeTypeDraft(null);
    }
    setEditing(false);
    setSuccess("Security Passcode changed successfully.");
  };

  const handleQuickChoice = (minutes) => {
    setLockDraft({ enabled: lockEnabledDraft, minutes });
    setCustomMinutesDraft(null);
    setLockSaveFailed(false);
  };

  const handleAutomaticLockToggle = () => {
    setLockDraft({ enabled: !lockEnabledDraft, minutes: lockMinutesDraft });
    setLockSaveFailed(false);
  };

  const handleCustomMinutesChange = (event) => {
    const raw = event.target.value;
    setCustomMinutesDraft(raw);
    setLockSaveFailed(false);

    const parsed = Number(raw);
    if (raw.trim() && Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_AUTO_LOCK_MINUTES) {
      setLockDraft({ enabled: lockEnabledDraft, minutes: Math.round(parsed) });
    }
  };

  const handleCustomMinutesBlur = () => {
    const parsed = Number(customMinutes);
    if (!customMinutes.trim() || !Number.isFinite(parsed) || parsed < 1 || parsed > MAX_AUTO_LOCK_MINUTES) {
      // Fall back to the last valid draft (or the saved value).
      setCustomMinutesDraft(null);
    }
  };

  const handleSaveAutomaticLockSettings = async () => {
    if (!isAutomaticLockDirty || lockSaving) return;

    setLockSaveFailed(false);
    setLockSaving(true);
    const saved = await saveAutomaticLockSettings({
      enabled: lockEnabledDraft,
      minutes: lockMinutesDraft,
    });
    setLockSaving(false);

    if (saved) {
      // The provider now holds the saved values; drop the drafts so the form
      // reflects exactly what was stored (including server-side rounding).
      setLockDraft(null);
      setCustomMinutesDraft(null);
    } else {
      setLockSaveFailed(true);
    }
  };

  const activeType = passcodeTypeDraft || passcodeType;
  const requirementChecks = securityPasscodeChecks(next, activeType);
  const confirmationMet = next.length > 0 && next === confirm;

  return (
    <>
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">Security</h2>
        <p className="settings-content-description">
          Manage sign-in credentials and application protection for HRIS.
        </p>
      </div>

      {success && <p className="settings-security-inline-success" role="status">{success}</p>}

      <AccountSecurity />

      <div className="settings-security-section settings-security-application">
        <div className="settings-security-section-header">
          <h3>Application Protection</h3>
          <p>Controls access to the HRIS application itself. This is separate from your account password.</p>
        </div>

        <div className="settings-security-grid settings-security-grid--passcode">
        <section className="settings-security-card settings-security-card--passcode">
          <div className="settings-security-card-header">
            <span className="settings-security-row-icon" aria-hidden="true">
              <LockKeyhole size={16} />
            </span>
            <div>
              <h3 className="settings-retirement-section-title">Security Passcode</h3>
              <p className="settings-retirement-section-desc">
                Protects access to the HRIS application. Enter it to unlock after sign-in or when the session is locked.
              </p>
            </div>
            <span className={`settings-security-status-badge ${hasPasscode ? "is-registered" : "is-unregistered"}`}>
              {hasPasscode ? (
                <>
                  <ShieldCheck size={12} aria-hidden="true" />
                  Registered
                </>
              ) : (
                <>
                  <ShieldAlert size={12} aria-hidden="true" />
                  Not Registered
                </>
              )}
            </span>
          </div>

          <div className="settings-security-actions">
            <button
              type="button"
              className="settings-security-secondary-btn"
              onClick={() => {
                setEditing((currentValue) => !currentValue);
                setSuccess("");
                setFormError("");
                setFieldError("");
              }}
              disabled={!hasPasscode}
            >
              <LockKeyhole size={16} aria-hidden="true" />
              Change Security Passcode
            </button>
          </div>
        </section>
      </div>

      <section className="settings-security-card settings-security-application-lock">
        <h3 className="settings-retirement-section-title">Lock Type</h3>
        <p className="settings-retirement-section-desc">
          Choose how you unlock HRIS. Only one type can be active at a time. Switching type requires setting a new passcode of that type; cancel to keep the current one.
        </p>
        <div className="settings-security-option-row">
          <label>
            <input
              type="radio"
              name="passcode-type"
              value="alphanumeric"
              checked={passcodeTypeValue === "alphanumeric"}
              onChange={() => { setPasscodeTypeDraft("alphanumeric"); setTypeSaveFailed(false); }}
            />{" "}
            Alphanumeric (8–32 letters &amp; numbers)
          </label>
        </div>
        <div className="settings-security-option-row">
          <label>
            <input
              type="radio"
              name="passcode-type"
              value="pin"
              checked={passcodeTypeValue === "pin"}
              onChange={() => { setPasscodeTypeDraft("pin"); setTypeSaveFailed(false); }}
            />{" "}
            PIN (6 digits)
          </label>
        </div>
        <div className="settings-security-save-row">
          {passcodeTypeDraft !== null && passcodeTypeValue !== passcodeType && (
            <button
              type="button"
              className="settings-security-secondary-btn"
              onClick={handleCancelPasscodeType}
              disabled={typeSaving}
            >
              Cancel
            </button>
          )}
          <SaveButton
            onClick={handleSavePasscodeType}
            disabled={passcodeTypeValue === passcodeType && !passcodeTypeDraft}
            dirty={passcodeTypeDraft !== null && passcodeTypeValue !== passcodeType}
            busy={typeSaving}
            failed={typeSaveFailed}
            showStatus
          >
            Save Lock Type
          </SaveButton>
        </div>
        <h3 className="settings-retirement-section-title">Application Lock Settings</h3>
        <p className="settings-retirement-section-desc">
          Lock an unattended HRIS session without signing you out. Your account password and authenticated session remain intact.
        </p>

        <div className="settings-security-option-row">
          <div>
            <div className="settings-preview-label">Manual Lock</div>
            <div className="settings-preview-hint">
              Use the profile menu and select Lock System to lock the application immediately. Unlocking returns you to this same page.
            </div>
          </div>
          <button
            type="button"
            className="settings-security-secondary-btn"
            onClick={lock}
          >
            <Lock size={16} aria-hidden="true" />
            Lock System
          </button>
        </div>

        <div className="settings-security-option-row">
          <div>
            <div className="settings-preview-label">Automatic Inactivity Lock</div>
            <div className="settings-preview-hint">
              Lock HRIS after no meaningful interaction. Keyboard activity, clicks, and scrolling reset the timer; mouse movement alone does not.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={lockEnabledDraft}
            aria-label="Toggle automatic inactivity lock"
            className={`settings-security-switch ${lockEnabledDraft ? "is-on" : ""}`}
            onClick={handleAutomaticLockToggle}
          >
            <span className="settings-security-switch-track" aria-hidden="true">
              <span className="settings-security-switch-thumb" />
            </span>
          </button>
        </div>

        <fieldset className="settings-security-option-row settings-security-timeout-choice" disabled={!lockEnabledDraft}>
          <legend className="settings-preview-label">Lock After Inactivity</legend>
          <div className="settings-preview-hint">
            Applies only to this browser session. Remember Me keeps authentication active, but never bypasses this lock.
          </div>
          <div className="settings-security-quick-options" aria-label="Quick inactivity timeout options">
            {QUICK_AUTO_LOCK_OPTIONS.map((minutes) => {
              const selected = lockMinutesDraft === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  className={`settings-security-quick-option ${selected ? "is-selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => handleQuickChoice(minutes)}
                >
                  {minutes} min
                </button>
              );
            })}
          </div>
          <div className="settings-security-custom-row">
            <label htmlFor="automatic-lock-minutes">Custom</label>
            <input
              id="automatic-lock-minutes"
              className="settings-security-custom-input"
              type="number"
              min={1}
              max={MAX_AUTO_LOCK_MINUTES}
              step={1}
              inputMode="numeric"
              value={customMinutes}
              onChange={handleCustomMinutesChange}
              onBlur={handleCustomMinutesBlur}
              aria-describedby="automatic-lock-minutes-hint"
            />
            <span>minutes</span>
          </div>
          <div className="settings-preview-hint" id="automatic-lock-minutes-hint">
            Choose a quick option or enter 1–{MAX_AUTO_LOCK_MINUTES} minutes. Current value: {lockMinutesDraft} minute{lockMinutesDraft === 1 ? "" : "s"}.
          </div>
        </fieldset>

        <div className="settings-security-save-row">
          <div>
            <div className="settings-preview-label">Settings</div>
            <div className="settings-preview-hint">
              Your changes will apply after saving.
            </div>
          </div>
          <SaveButton
            onClick={handleSaveAutomaticLockSettings}
            disabled={!isAutomaticLockDirty}
            dirty={isAutomaticLockDirty}
            busy={lockSaving}
            failed={lockSaveFailed}
            hintId="save-automatic-lock-hint"
            showStatus
          >
            Save Changes
          </SaveButton>
        </div>
      </section>

      {editing && hasPasscode && (
        <form className="settings-security-card settings-security-change-form" onSubmit={handleChange} noValidate>
          <div className="settings-security-change-header">
            <div>
              <h4>Change Security Passcode</h4>
              <p className="settings-preview-hint">
                Enter your current Security Passcode, then choose a new one that is 8–32 letters and numbers, with at least one of each.
              </p>
            </div>
          </div>

          {formError && (
            <p className="settings-security-inline-error" role="alert">{formError}</p>
          )}

          {activeType === "pin" ? (
            <PinInput
              id="current-security-passcode"
              label="Current PIN"
              value={current}
              onChange={(value) => {
                setCurrent(value);
                setFormError("");
                setFieldError("");
              }}
            />
          ) : (
            <PasscodeField
              id="current-security-passcode"
              label="Current Security Passcode"
              value={current}
              onChange={(value) => {
                setCurrent(value);
                setFormError("");
                setFieldError("");
              }}
              visible={showCurrent}
              onToggle={() => setShowCurrent((value) => !value)}
              autoComplete="current-password"
            />
          )}
          {fieldError === "current" && (
            <p className="security-passcode-field-error" role="alert">Current Security Passcode is incorrect.</p>
          )}

          {activeType === "pin" ? (
            <PinInput
              id="new-security-passcode-settings"
              label="New PIN"
              value={next}
              onChange={(value) => {
                setNext(value);
                setFormError("");
              }}
            />
          ) : (
            <PasscodeField
              id="new-security-passcode-settings"
              label="New Security Passcode"
              value={next}
              onChange={(value) => {
                setNext(value);
                setFormError("");
              }}
              visible={showNext}
              onToggle={() => setShowNext((value) => !value)}
              autoComplete="new-password"
            />
          )}

          {activeType === "pin" ? (
            <PinInput
              id="confirm-security-passcode-settings"
              label="Confirm PIN"
              value={confirm}
              onChange={(value) => {
                setConfirm(value);
                setFormError("");
              }}
            />
          ) : (
            <PasscodeField
              id="confirm-security-passcode-settings"
              label="Confirm New Security Passcode"
              value={confirm}
              onChange={(value) => {
                setConfirm(value);
                setFormError("");
              }}
              visible={showConfirm}
              onToggle={() => setShowConfirm((value) => !value)}
              autoComplete="new-password"
            />
          )}

          <ul className="security-passcode-requirements" aria-label="New Security Passcode requirements">
            {requirementChecks.map((item) => (
              <li key={item.label} className={item.met ? "is-met" : ""}>
                <span aria-hidden="true">{item.met ? "✓" : "×"}</span>
                <span>{item.label}</span>
              </li>
            ))}
            <li className={confirmationMet ? "is-met" : ""}>
              <span aria-hidden="true">{confirmationMet ? "✓" : "×"}</span>
              <span>Confirm matches</span>
            </li>
          </ul>

          <div className="settings-security-form-actions">
            <button
              type="button"
              className="settings-security-secondary-btn"
              onClick={() => {
                resetForm();
                setPasscodeTypeDraft(null);
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="settings-security-secondary-btn"
              disabled={passcodeSaving || !current || !next || !confirm}
            >
              <LockKeyhole size={16} aria-hidden="true" />
              {passcodeSaving ? "Changing…" : "Change Security Passcode"}
            </button>
          </div>
        </form>
      )}
      </div>
    </div>
    {/* type change is now applied together with the new passcode; no separate confirm needed */}
    </>
  );
}
