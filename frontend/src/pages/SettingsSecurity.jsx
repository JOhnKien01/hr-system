import { useState } from "react";
import { KeyRound, Lock, LockKeyhole, ShieldAlert, ShieldCheck, Timer } from "lucide-react";

import ChangePasscodeModal from "../components/auth/ChangePasscodeModal";
import SaveButton from "../components/ui/SaveButton";
import AccountSecurity from "../components/account/AccountSecurity";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSaveBar,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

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
      <SettingsPageHeader
        icon={<ShieldCheck size={18} />}
        title="Security"
        description="Protect your account and this workstation. The passcode guards the app even while your session stays open."
        actions={
          <span className={`settings-pill ${hasPasscode ? "settings-pill--success" : "settings-pill--warning"}`}>
            {hasPasscode ? (
              <>
                <ShieldCheck size={12} aria-hidden="true" />
                Passcode registered
              </>
            ) : (
              <>
                <ShieldAlert size={12} aria-hidden="true" />
                No passcode
              </>
            )}
          </span>
        }
      />

      {success && <SettingsNotice tone="success">{success}</SettingsNotice>}

      <SettingsSection
        icon={<KeyRound size={16} />}
        title="Login Credentials"
        description="The email address you sign in with, and your account password."
        flush
      >
        <AccountSecurity />
      </SettingsSection>

      <SettingsSection
        icon={<LockKeyhole size={16} />}
        title="Application Lock"
        description="Lock the app by hand, or let it lock itself after a set time with no activity."
        flush
      >
        <div className="settings-row-list">
          <div className="settings-control-row">
            <div className="settings-control-body">
              <span className="settings-control-title">Application lock passcode</span>
              <p className="settings-control-hint">
                Active lock type: {LOCK_TYPE_LABEL[passcodeType] || LOCK_TYPE_LABEL.alphanumeric}
              </p>
            </div>
            <button
              type="button"
              className="settings-security-secondary-btn"
              onClick={() => {
                setSuccess("");
                setChangeOpen(true);
              }}
              disabled={!hasPasscode}
            >
              <LockKeyhole size={15} aria-hidden="true" />
              Change Passcode
            </button>
          </div>

          <div className="settings-control-row">
            <div className="settings-control-body">
              <span className="settings-control-title">Manual lock</span>
              <p className="settings-control-hint">
                Lock right now. The unlock screen asks for the passcode.
              </p>
            </div>
            <button type="button" className="settings-security-secondary-btn" onClick={lock} disabled={!hasPasscode}>
              <Lock size={15} aria-hidden="true" />
              Lock System
            </button>
          </div>

          <div className="settings-control-row">
            <div className="settings-control-body">
              <span className="settings-control-title">Automatic inactivity lock</span>
              <p className="settings-control-hint">
                Lock the app when nobody uses it for the timeout set below.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={lockEnabledDraft}
              aria-label="Toggle automatic inactivity lock"
              className={`settings-switch ${lockEnabledDraft ? "is-on" : ""}`}
              onClick={handleAutomaticLockToggle}
            >
              <span className="settings-switch-track" aria-hidden="true">
                <span className="settings-switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<Timer size={16} />}
        title="Inactivity Timeout"
        description="How long the app waits before it locks itself. Pick a preset or type a value from 1 to 120 minutes."
      >
        <fieldset className="settings-timeout-fieldset" disabled={!lockEnabledDraft}>
          <legend className="settings-field-label">Timeout</legend>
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
          <div className="settings-input-group" style={{ marginTop: 12 }}>
            <label className="settings-field-label" htmlFor="automatic-lock-minutes" style={{ margin: 0 }}>
              Custom
            </label>
            <input
              id="automatic-lock-minutes"
              className="settings-input"
              type="number"
              min={1}
              max={MAX_AUTO_LOCK_MINUTES}
              step={1}
              inputMode="numeric"
              value={customMinutes}
              onChange={handleCustomMinutesChange}
              onBlur={handleCustomMinutesBlur}
            />
            <span className="settings-input-unit">minutes</span>
          </div>
          {!lockEnabledDraft && (
            <p className="settings-field-hint">Turn on automatic inactivity lock to change the timeout.</p>
          )}
        </fieldset>
      </SettingsSection>

      <SettingsSaveBar
        title={isAutomaticLockDirty ? "Unsaved lock settings" : "Lock settings saved"}
        hint="Automatic lock changes apply after saving."
      >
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
      </SettingsSaveBar>

      <ChangePasscodeModal
        open={changeOpen}
        passcodeType={passcodeType}
        onCancel={() => setChangeOpen(false)}
        onSuccess={(message) => {
          setChangeOpen(false);
          setSuccess(message);
        }}
      />
    </div>
  );
}
