import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader,
  Lock,
  Check,
  X,
  ShieldCheck,
} from "lucide-react";

import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import {
  securityPasscodeChecks,
  validateSecurityPasscodeConfirmation,
  formatLockoutCountdown,
} from "../utils/securityPasscode";

import dotrLogo from "../assets/Dotr_logo.png";

import "../styles/components/SecurityPasscode.css";

function PasscodeField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  autoComplete,
  error,
  disabled = false,
  inputRef,
  autoFocus = false,
}) {
  return (
    <div className="security-passcode-field">
      <label htmlFor={id}>{label}</label>
      <div className="security-passcode-input-group">
        <Lock size={16} aria-hidden="true" className="security-passcode-input-icon" />
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="security-passcode-input"
        />
        <button
          type="button"
          className="security-passcode-toggle"
          aria-label={visible ? "Hide passcode" : "Show passcode"}
          aria-pressed={visible}
          disabled={disabled}
          onClick={onToggleVisible}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="security-passcode-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function RequirementList({ passcode, confirmation, showConfirmation }) {
  const checks = securityPasscodeChecks(passcode);
  const confirmationMet = passcode.length > 0 && passcode === confirmation;

  return (
    <ul className="security-passcode-requirements" aria-label="Security Passcode requirements">
      {checks.map((item) => (
        <li key={item.label} className={item.met ? "is-met" : ""}>
          {item.met ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}
          <span>{item.label}</span>
        </li>
      ))}
      {showConfirmation && (
        <li className={confirmationMet ? "is-met" : ""}>
          {confirmationMet ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}
          <span>Confirm Passcode matches</span>
        </li>
      )}
    </ul>
  );
}

function Branding({ title, description }) {
  return (
    <div className="security-passcode-header">
      <div className="security-passcode-icon">
        <img src={dotrLogo} alt="" className="security-passcode-logo" />
      </div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

function StatusScreen({ title, description, loading = false, onRetry }) {
  return (
    <div className="login-page security-passcode-page">
      <div className="login-wrapper">
        <section className="login-card security-passcode-card" aria-live="polite">
          <Branding title={title} description={description} />
          {loading ? (
            <div className="security-passcode-status">
              <Loader size={22} className="security-passcode-spin" aria-hidden="true" />
              <span>Please wait…</span>
            </div>
          ) : onRetry ? (
            <button type="button" className="security-passcode-primary" onClick={onRetry}>
              Try Again
            </button>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export default function SecurityPasscodeScreen() {
  const {
    status,
    loadError,
    refreshState,
    registerPasscode,
    completeRegistration,
    unlock,
    lockoutUntil,
    refreshLockout,
  } = useSecurityPasscode();

  if (status === "loading") {
    return (
      <StatusScreen
        title="Loading Security Settings"
        description="Checking your Security Passcode. This only takes a moment."
        loading
      />
    );
  }

  if (status === "error") {
    return (
      <StatusScreen
        title="Security Settings Unavailable"
        description={loadError || "Could not load your Security Passcode settings."}
        onRetry={refreshState}
      />
    );
  }

  if (status === "registration") {
    return <SetupScreen registerPasscode={registerPasscode} completeRegistration={completeRegistration} />;
  }
  return <UnlockScreen unlock={unlock} lockoutUntil={lockoutUntil} refreshLockout={refreshLockout} />;
}

function SetupScreen({ registerPasscode, completeRegistration }) {
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);
  const newPasscodeRef = useRef(null);
  const successRef = useRef(null);

  useEffect(() => {
    if (created) successRef.current?.focus();
    else newPasscodeRef.current?.focus();
  }, [created]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const validationError = validateSecurityPasscodeConfirmation(newPasscode, confirmPasscode);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    const result = await registerPasscode(newPasscode);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    setError("");
    setCreated(true);
  };

  if (created) {
    return (
      <div className="login-page security-passcode-page">
        <div className="login-wrapper">
          <section className="login-card security-passcode-card security-passcode-success" aria-live="polite">
            <Branding
              title="Security Passcode Created"
              description="Your Security Passcode has been registered successfully."
            />
            <button
              ref={successRef}
              type="button"
              className="security-passcode-primary"
              onClick={completeRegistration}
            >
              Continue to HRIS
            </button>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page security-passcode-page">
      <div className="login-wrapper">
        <form className="login-card security-passcode-card" onSubmit={handleSubmit} noValidate>
          <Branding
            title="Set Up Your Security Passcode"
            description="Create a personal unlock passcode to protect HRIS whenever you leave your computer unattended. It is separate from your account password and required to access your session."
          />

          <div className="security-passcode-alert-slot">
            {error && (
              <p className="security-passcode-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}
          </div>

          <PasscodeField
            id="new-security-passcode"
            label="New Passcode"
            value={newPasscode}
            onChange={(value) => {
              setNewPasscode(value);
              setError("");
            }}
            visible={showPasscode}
            onToggleVisible={() => setShowPasscode((value) => !value)}
            autoComplete="new-password"
            inputRef={newPasscodeRef}
            autoFocus
          />

          <PasscodeField
            id="confirm-security-passcode"
            label="Confirm Passcode"
            value={confirmPasscode}
            onChange={(value) => {
              setConfirmPasscode(value);
              setError("");
            }}
            visible={showConfirmation}
            onToggleVisible={() => setShowConfirmation((value) => !value)}
            autoComplete="new-password"
          />

          <RequirementList passcode={newPasscode} confirmation={confirmPasscode} showConfirmation />

          <button
            type="submit"
            className="security-passcode-primary"
            disabled={submitting || !newPasscode || !confirmPasscode}
          >
            {submitting ? (
              <>
                <Loader size={16} className="security-passcode-spin" aria-hidden="true" />
                Creating…
              </>
            ) : (
              "Create Security Passcode"
            )}
          </button>

          <p className="security-passcode-footnote">
            Your passcode is stored securely on your account and required to unlock this application. It is separate from your account password.
          </p>
        </form>
      </div>
    </div>
  );
}

function UnlockScreen({ unlock, lockoutUntil, refreshLockout }) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  // Local clock for the lockout countdown; the expiration itself always
  // comes from the server (context), never from this timer.
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const untilMs = lockoutUntil ? new Date(lockoutUntil).getTime() : 0;
  const locked = untilMs > now;
  const remainingSeconds = locked ? Math.max(0, Math.ceil((untilMs - now) / 1000)) : 0;

  // Ticks once a second while locked; at zero, re-checks the server instead
  // of trusting the local timer to unlock the controls.
  useEffect(() => {
    if (!locked) return undefined;
    const timerId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [locked]);

  useEffect(() => {
    if (untilMs && untilMs <= now) {
      refreshLockout?.();
    }
  }, [untilMs, now, refreshLockout]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    // Locked (or already verifying): Enter/click/speed-clicks must never
    // reach the server — the backend rejects these without counting an
    // attempt, and the controls stay disabled regardless.
    if (checking || locked) return;
    if (!value) {
      setError("Enter your Security Passcode.");
      return;
    }

    setChecking(true);
    setError("");
    const result = await unlock(value);
    if (!result.ok) {
      if (!result.locked) {
        setError(result.message || "Incorrect Security Passcode. Please try again.");
      }
      setChecking(false);
      if (!result.locked) {
        inputRef.current?.focus();
        inputRef.current?.select();
      }
      return;
    }
    // The gate unmounts this screen and renders the previous page.
  };

  return (
    <div className="login-page security-passcode-page">
      <div className="login-wrapper">
        <form className="login-card security-passcode-card security-passcode-unlock" onSubmit={handleSubmit}>
          <Branding
            title="Unlock HRIS"
            description="Enter your Security Passcode to continue."
          />

          <PasscodeField
            id="unlock-security-passcode"
            label="Security Passcode"
            value={value}
            onChange={(nextValue) => {
              setValue(nextValue);
              setError("");
            }}
            visible={visible}
            onToggleVisible={() => setVisible((current) => !current)}
            autoComplete="current-password"
            disabled={checking || locked}
            inputRef={inputRef}
            autoFocus
          />

          <button type="submit" className="security-passcode-primary" disabled={checking || !value || locked}>
            {checking ? (
              <>
                <Loader size={16} className="security-passcode-spin" aria-hidden="true" />
                Unlocking...
              </>
            ) : (
              <>
                <ShieldCheck size={16} aria-hidden="true" />
                Unlock HRIS
              </>
            )}
          </button>

          <div className="security-passcode-alert-slot">
            {locked ? (
              <p className="security-passcode-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{`Too many incorrect attempts. Try again in ${formatLockoutCountdown(remainingSeconds)}.`}</span>
              </p>
            ) : (
              error && (
                <p className="security-passcode-alert" role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )
            )}
          </div>

          <button
            type="button"
            className="security-passcode-link"
            onClick={() => setRecoveryOpen((open) => !open)}
            aria-expanded={recoveryOpen}
            aria-controls="security-passcode-recovery"
          >
            Forgot Passcode?
          </button>

          {recoveryOpen && (
            <div id="security-passcode-recovery" className="security-passcode-recovery" role="status">
              Secure passcode recovery will be available in a future implementation. Your account password cannot reset this passcode yet.
            </div>
          )}

          <p className="security-passcode-footnote">
            Your passcode is verified against your account on the server and is separate from your account password.
          </p>
        </form>
      </div>
    </div>
  );
}
