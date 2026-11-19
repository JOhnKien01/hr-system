import { useState } from "react";
import { Lock, LockKeyhole, ShieldCheck, ShieldAlert } from "lucide-react";

import ChangePasscodeModal from "../components/ChangePasscodeModal";
import SaveButton from "../components/SaveButton";
import AccountSecurity from "../components/AccountSecurity";

import { useSecurityPasscode } from "../context/SecurityPasscodeContext";

import "../styles/pages/Settings.css";
import "../styles/components/SecurityPasscode.css";

const QUICK_AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];
const MAX_AUTO_LOCK_MINUTES = 120;

const LOCK_TYPE_LABEL = {
  pin: "6-digit PIN",
  alphanumeric: "Alphanumeric (8–32 letters and numbers)",
};

export default function SettingsSecurity() {
  const {
    hasPasscode,
    automaticLockEnabled,
    automaticLockMinutes,
    passcodeType,
    saveAutomaticLockSettings,
    lock,
  } = useSecurityPasscode();

  const [changeOpen, setChangeOpen] = useState(false);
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
  const lockEnabledDraft = lockDraft?.enabled ?? automaticLockEnabled;
  const lockMinutesDraft = lockDraft?.minutes ?? automaticLockMinutes;
  const customMinutes = customMinutesDraft ?? String(lockMinutesDraft);
  const isAutomaticLockDirty =
    lockEnabledDraft !== automaticLockEnabled || lockMinutesDraft !== automaticLockMinutes;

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

            <div className="settings-security-status-row">
              <span className="settings-preview-label">Active lock type</span>
              <span className="settings-preview-hint">{LOCK_TYPE_LABEL[passcodeType] || LOCK_TYPE_LABEL.alphanumeric}</span>
            </div>

            <div className="settings-security-actions">
              <button
                type="button"
                className="settings-security-primary-btn"
                onClick={() => { setSuccess(""); setChangeOpen(true); }}
                disabled={!hasPasscode}
              >
                <LockKeyhole size={16} aria-hidden="true" />
                Change Passcode
              </button>
              {!hasPasscode && (
                <span className="settings-preview-hint">
                  Register a passcode from the lock screen before changing it.
                </span>
              )}
            </div>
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
      </div>

      <ChangePasscodeModal
        open={changeOpen}
        passcodeType={passcodeType}
        onCancel={() => setChangeOpen(false)}
        onSuccess={(message) => { setChangeOpen(false); setSuccess(message); }}
      />
    </div>
  );
}
