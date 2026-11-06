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
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  // A null draft means "follow the saved settings". The page is mounted before
  // the passcode provider finishes loading, so drafts initialized once from the
  // defaults would stay stale and overwrite the real saved values. Deriving
  // them from context keeps the form correct after loading and after saving,
  // while a non-null draft preserves unsaved edits.
  const [lockDraft, setLockDraft] = useState(null);
  const [customMinutesDraft, setCustomMinutesDraft] = useState(null);
  const [lockSaveMessage, setLockSaveMessage] = useState("");
  const [lockSaving, setLockSaving] = useState(false);
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const lockEnabledDraft = lockDraft?.enabled ?? automaticLockEnabled;
  const lockMinutesDraft = lockDraft?.minutes ?? automaticLockMinutes;
  const customMinutes = customMinutesDraft ?? String(lockMinutesDraft);
  const isAutomaticLockDirty =
    lockEnabledDraft !== automaticLockEnabled || lockMinutesDraft !== automaticLockMinutes;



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

    const validationError = validateSecurityPasscodeConfirmation(next, confirm);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setPasscodeSaving(true);
    const result = await changePasscode(current, next);
    setPasscodeSaving(false);

    if (!result.ok) {
      setFormError(result.message);
      if (result.field === "current") setFieldError("current");
      return;
    }

    resetForm();
    setEditing(false);
    setSuccess("Security Passcode changed successfully.");
  };

  const handleQuickChoice = (minutes) => {
    setLockDraft({ enabled: lockEnabledDraft, minutes });
    setCustomMinutesDraft(null);
    setLockSaveMessage("");
  };

  const handleAutomaticLockToggle = () => {
    setLockDraft({ enabled: !lockEnabledDraft, minutes: lockMinutesDraft });
    setLockSaveMessage("");
  };

  const handleCustomMinutesChange = (event) => {
    const raw = event.target.value;
    setCustomMinutesDraft(raw);
    setLockSaveMessage("");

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

    setLockSaveMessage("");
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
    }

    setLockSaveMessage(
      saved
        ? "Application Lock Settings saved."
        : "Could not save the Application Lock Settings. Please try again.",
    );
  };

  const requirementChecks = securityPasscodeChecks(next);
  const confirmationMet = next.length > 0 && next === confirm;

  return (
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
            <button
              type="button"
              className="settings-security-secondary-btn"
              onClick={() => setRecoveryOpen((open) => !open)}
            >
              Forgot Security Passcode?
            </button>
          </div>

          {recoveryOpen && (
            <div className="settings-security-inline-note" role="status">
              Secure Security Passcode recovery will be available in a future implementation. The current prototype cannot recover or verify a forgotten passcode.
            </div>
          )}
        </section>
      </div>

      <section className="settings-security-card settings-security-application-lock">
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

        {lockSaveMessage && (
          <p
            className={
              lockSaveMessage === "Application Lock Settings saved."
                ? "settings-security-inline-success"
                : "settings-security-inline-error"
            }
            role="status"
          >
            {lockSaveMessage}
          </p>
        )}

        <div className="settings-security-save-row">
          <div>
            <div className="settings-preview-label">Confirmation</div>
            <div className="settings-preview-hint">
              Changes apply only after you save them.
            </div>
          </div>
          <SaveButton
            onClick={handleSaveAutomaticLockSettings}
            disabled={!isAutomaticLockDirty}
            busy={lockSaving}
            hintId="save-automatic-lock-hint"
            showHint
          >
            Save Settings
          </SaveButton>
        </div>
      </section>

      {editing && hasPasscode && (
        <form className="settings-security-card settings-security-change-form" onSubmit={handleChange} noValidate>
          <div className="settings-security-change-header">
            <div>
              <h4>Change Security Passcode</h4>
              <p className="settings-preview-hint">
                Enter your current Security Passcode, then choose a new one with at least one letter and one number.
              </p>
            </div>
          </div>

          {formError && (
            <p className="settings-security-inline-error" role="alert">{formError}</p>
          )}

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
          {fieldError === "current" && (
            <p className="security-passcode-field-error" role="alert">Current Security Passcode is incorrect.</p>
          )}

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
  );
}
