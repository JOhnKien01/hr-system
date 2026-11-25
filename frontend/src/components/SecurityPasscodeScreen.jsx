import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Clock,
  Eye,
  EyeOff,
  Loader,
  Lock,
  LogOut,
  Check,
  X,
} from "lucide-react";

import { logout } from "../api/authApi";
import ConfirmDialog from "./ConfirmDialog";
import PinInput from "./PinInput";

import { useSecurityPasscode } from "../context/SecurityPasscodeContext";
import { useAccount, useAccountDisplay } from "../context/account";
import {
  SECURITY_PASSCODE_MAX_LENGTH,
  SECURITY_PASSCODE_MAX_ATTEMPTS,
  securityPasscodeChecks,
  validateSecurityPasscodeConfirmation,
  formatLockoutCountdown,
} from "../utils/securityPasscode";
import { createSubmitLock } from "../utils/submitLock";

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
  showCounter = false,
  placeholder,
  maxLength,
  inputMode,
}) {
  // The passcode is case-sensitive and alphanumeric, so a Caps Lock warning is
  // far more useful here than on a numeric PIN field.
  const [capsLock, setCapsLock] = useState(false);
  const trackCapsLock = (event) => {
    if (typeof event.getModifierState === "function") {
      setCapsLock(event.getModifierState("CapsLock"));
    }
  };

  return (
    <div className="security-passcode-field">
      <div className="security-passcode-label-row">
        <label htmlFor={id}>{label}</label>
        {showCounter && (
          <span className="security-passcode-counter" aria-hidden="true">
            {value.length}/{maxLength || SECURITY_PASSCODE_MAX_LENGTH}
          </span>
        )}
      </div>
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
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={maxLength || SECURITY_PASSCODE_MAX_LENGTH}
           inputMode={inputMode || "text"}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={trackCapsLock}
          onKeyUp={trackCapsLock}
          onBlur={() => setCapsLock(false)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`security-passcode-input ${maxLength && maxLength <= 6 ? "security-passcode-input--pin" : ""}`}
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
      {capsLock && !disabled && (
        <p className="security-passcode-caps" role="status">
          <AlertCircle size={12} aria-hidden="true" />
          Caps Lock is on — passcodes are case-sensitive.
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="security-passcode-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function RequirementList({ passcode, confirmation, showConfirmation, type = "alphanumeric" }) {
  const checks = securityPasscodeChecks(passcode, type);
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

// Whose session this passcode protects. Shown on the unlock card and on the
// setup/created cards, since a passcode is per-account: on a shared workstation
// it avoids "am I locking my own session?" doubts. Falls back to initials when
// there is no photo.
function AccountIdentity() {
  const { account } = useAccount();
  const { name, role, email, picture, initials } = useAccountDisplay();
  const [failedSrc, setFailedSrc] = useState("");
  const [avatarRetry, setAvatarRetry] = useState(0);
  const [hasRetried, setHasRetried] = useState(false);

  // Retry the avatar after a network hiccup instead of staying on initials.
  useEffect(() => {
    setFailedSrc("");
    setAvatarRetry(0);
    setHasRetried(false);
  }, [picture]);

  useEffect(() => {
    const retry = () => {
      setFailedSrc("");
      setAvatarRetry((n) => n + 1);
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  // No profile loaded (failed request): show nothing rather than a "?" card.
  if (!account) return null;
  const showsInitials = !picture || failedSrc === picture;
  const meta = role || email;

  return (
    <div className="security-passcode-identity">
      <span
        className={`security-passcode-avatar${showsInitials ? "" : " security-passcode-avatar-photo"}`}
      >
        {showsInitials ? (
          <span className="security-passcode-avatar-initials">{initials || "?"}</span>
        ) : (
          <img
            src={avatarRetry > 0 && picture ? `${picture}${picture.includes("?") ? "&" : "?"}r=${avatarRetry}` : picture}
            alt=""
            aria-hidden="true"
            onError={() => {
              setFailedSrc(picture);
              if (!hasRetried) {
                setHasRetried(true);
                window.setTimeout(() => {
                  setFailedSrc("");
                  setAvatarRetry((n) => n + 1);
                }, 2000);
              }
            }}
          />
        )}
        <span className="security-passcode-avatar-lock" aria-hidden="true">
          <Lock size={11} />
        </span>
      </span>
      <div className="security-passcode-identity-text">
        <p className="security-passcode-identity-name">{name}</p>
        {meta && <p className="security-passcode-identity-meta">{meta}</p>}
      </div>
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
    remainingAttempts,
    refreshLockout,
    resetPasscode,
    passcodeType,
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
    return <SetupScreen registerPasscode={registerPasscode} completeRegistration={completeRegistration} passcodeType={passcodeType} />;
  }
  return (
    <UnlockScreen
      unlock={unlock}
      lockoutUntil={lockoutUntil}
      remainingAttempts={remainingAttempts}
      refreshLockout={refreshLockout}
      resetPasscode={resetPasscode}
      passcodeType={passcodeType}
    />
  );
}

function SetupScreen({ registerPasscode, completeRegistration, passcodeType = "alphanumeric" }) {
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

    const validationError = validateSecurityPasscodeConfirmation(newPasscode, confirmPasscode, passcodeType);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    const result = await registerPasscode(newPasscode, passcodeType);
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

            <AccountIdentity />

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
            description="Create a personal unlock passcode (8–32 letters and numbers) to protect HRIS whenever you leave your computer unattended. It is separate from your account password and required to access your session."
          />

          <AccountIdentity />

          <div className="security-passcode-alert-slot">
            {error && (
              <p className="security-passcode-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}
          </div>

          {passcodeType === "pin" ? (
            <PinInput
              id="new-security-passcode"
              label="New PIN"
              value={newPasscode}
              onChange={(value) => {
                setNewPasscode(value);
                setError("");
              }}
              autoFocus
            />
          ) : (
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
              showCounter
              placeholder="Letters and numbers"
            />
          )}

          {passcodeType === "pin" ? (
            <PinInput
              id="confirm-security-passcode"
              label="Confirm PIN"
              value={confirmPasscode}
              onChange={(value) => {
                setConfirmPasscode(value);
                setError("");
              }}
            />
          ) : (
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
          )}

          <RequirementList passcode={newPasscode} confirmation={confirmPasscode} showConfirmation type={passcodeType} />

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

function UnlockScreen({ unlock, lockoutUntil, remainingAttempts, refreshLockout, resetPasscode, passcodeType = "alphanumeric" }) {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  // Forgotten-passcode recovery: the account password proves identity, then a
  // new passcode replaces the old one. No email link — the session already
  // exists.
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryNew, setRecoveryNew] = useState("");
  const [recoveryConfirm, setRecoveryConfirm] = useState("");
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [showRecoveryNew, setShowRecoveryNew] = useState(false);
  const [showRecoveryConfirm, setShowRecoveryConfirm] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  // Local clock for the lockout countdown; the expiration itself always
  // comes from the server (context), never from this timer.
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef(null);
  const submitLock = useRef(createSubmitLock()).current;
  const refocusAfterAttemptRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Focus after React has re-enabled the input. A direct focus in the async
  // submit handler would hit a still-disabled box.
  useEffect(() => {
    if (!checking && refocusAfterAttemptRef.current) {
      refocusAfterAttemptRef.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [checking]);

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

  // Leaving the lock screen entirely: ends the server session (which also purges
  // this account's local drafts, see api/authApi.logout) and returns to the
  // login page. Same behaviour as the navbar's Sign out, but gated by a
  // confirmation so a stray click can't drop the session.
  const handleSignOut = () => {
    if (signingOut) return;
    setSignOutConfirmOpen(true);
  };

  const confirmSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logout();
    } catch {
      /* backend down — the UI signs out regardless */
    }
    navigate("/");
  };

  const handleRecoverySubmit = async (event) => {
    event.preventDefault();
    if (recoveryBusy) return;
    setRecoveryError("");

    if (!recoveryPassword) {
      setRecoveryError("Enter your account password.");
      return;
    }
    const validationError = validateSecurityPasscodeConfirmation(recoveryNew, recoveryConfirm, passcodeType);
    if (validationError) {
      setRecoveryError(validationError);
      return;
    }

    setRecoveryBusy(true);
    const result = await resetPasscode(recoveryPassword, recoveryNew, passcodeType);
    if (!result.ok) {
      setRecoveryBusy(false);
      setRecoveryError(result.message);
      return;
    }

    // The reset already cleared the server lockout. Verify the new passcode so
    // the gate opens instead of making the user type it a second time.
    const unlocked = await unlock(recoveryNew);
    if (!unlocked?.ok) {
      setRecoveryBusy(false);
      setRecoveryError(unlocked?.message || "Passcode reset. Enter the new passcode to unlock.");
    }
    // On success the gate unmounts this screen.
  };

  // The button and PIN auto-submit share this one path: same lockout check,
  // same synchronous submit lock, same API call, same feedback.
  const submitCode = async (code) => {
    // A completed PIN and a fast click can arrive in the same tick, before
    // React re-renders the disabled controls. The lock decides synchronously.
    if (locked || !code || !submitLock.start()) return;
    setChecking(true);
    setError("");
    setRateLimited(false);
    try {
      const result = await unlock(code);
      if (!result.ok) {
        setRateLimited(Boolean(result.rateLimited));
        if (!result.locked) {
          setError(result.message || "Incorrect Security Passcode. Please try again.");
        }
        // Clearing local input never touches the server's attempt counters.
        if (passcodeType === "pin") setValue("");
        refocusAfterAttemptRef.current = true;
        setChecking(false);
      }
      // On success the gate unmounts this screen and renders the previous page.
    } finally {
      submitLock.finish();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!value) {
      setError("Enter your Security Passcode.");
      return;
    }
    submitCode(value);
  };

  const handlePinComplete = (code) => {
    if (passcodeType === "pin") submitCode(code);
  };

  return (
    <div className="login-page security-passcode-page">
      <div className="login-wrapper">
        <div className="login-card security-passcode-card security-passcode-unlock">
          <Branding
            title="Unlock HRIS"
            description="Enter your Security Passcode to continue."
          />

          <AccountIdentity />

          <div
            className="security-passcode-unlock-form"
            onKeyDown={(event) => {
              // No nested <form>: keep Enter-to-unlock without letting an
              // ancestor form (or a stale HMR tree) own this submit.
              if (event.key === "Enter" && event.target.tagName === "INPUT") {
                event.preventDefault();
                handleSubmit(event);
              }
            }}
          >
          {passcodeType === "pin" ? (
            <PinInput
              id="unlock-security-passcode"
              label="PIN"
              value={value}
              onChange={(nextValue) => {
                setValue(nextValue);
                setError("");
              }}
              onComplete={handlePinComplete}
              inputRef={inputRef}
              disabled={checking || locked}
              autoFocus
            />
          ) : (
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
          )}

          <button type="button" className="security-passcode-primary" onClick={handleSubmit} disabled={checking || !value || locked}>
            {checking ? (
              <>
                <Loader size={16} className="security-passcode-spin" aria-hidden="true" />
                Unlocking...
              </>
            ) : (
              <>
                Unlock HRIS
              </>
            )}
          </button>

          <div className="security-passcode-alert-slot" aria-live="polite">
            {rateLimited ? (
              <p className="security-passcode-alert security-passcode-alert-rate" role="status">
                <Clock size={15} aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : locked ? (
              <p className="security-passcode-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{`Too many incorrect attempts. This account is temporarily locked; try again in ${formatLockoutCountdown(remainingSeconds)}.`}</span>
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

          {!locked && Number.isFinite(remainingAttempts) && remainingAttempts > 0 && remainingAttempts < SECURITY_PASSCODE_MAX_ATTEMPTS && (
            <p className="security-passcode-attempts-hint">
              {remainingAttempts} {remainingAttempts === 1 ? "attempt" : "attempts"} remaining before a temporary lockout.
            </p>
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
            <form
              id="security-passcode-recovery"
              className="security-passcode-recovery"
              onSubmit={handleRecoverySubmit}
              noValidate
            >
              <h2 className="security-passcode-recovery-title">Recover your Security Passcode</h2>
              <p className="security-passcode-recovery-text">
                Confirm your account password, then choose a new Security Passcode.
                Your account password is not changed.
              </p>

              <PasscodeField
                id="recovery-account-password"
                label="Account Password"
                value={recoveryPassword}
                onChange={(nextValue) => {
                  setRecoveryPassword(nextValue);
                  setRecoveryError("");
                }}
                visible={showRecoveryPassword}
                onToggleVisible={() => setShowRecoveryPassword((current) => !current)}
                autoComplete="current-password"
                disabled={recoveryBusy}
              />

              {passcodeType === "pin" ? (
                <PinInput
                  id="recovery-new-passcode"
                  label="New PIN"
                  value={recoveryNew}
                  onChange={(nextValue) => {
                    setRecoveryNew(nextValue);
                    setRecoveryError("");
                  }}
                  disabled={recoveryBusy}
                />
              ) : (
                <PasscodeField
                  id="recovery-new-passcode"
                  label="New Security Passcode"
                  value={recoveryNew}
                  onChange={(nextValue) => {
                    setRecoveryNew(nextValue);
                    setRecoveryError("");
                  }}
                  visible={showRecoveryNew}
                  onToggleVisible={() => setShowRecoveryNew((current) => !current)}
                  autoComplete="new-password"
                  disabled={recoveryBusy}
                  showCounter
                  placeholder="Letters and numbers"
                />
              )}

              {passcodeType === "pin" ? (
                <PinInput
                  id="recovery-confirm-passcode"
                  label="Confirm PIN"
                  value={recoveryConfirm}
                  onChange={(nextValue) => {
                    setRecoveryConfirm(nextValue);
                    setRecoveryError("");
                  }}
                  disabled={recoveryBusy}
                />
              ) : (
                <PasscodeField
                  id="recovery-confirm-passcode"
                  label="Confirm New Security Passcode"
                  value={recoveryConfirm}
                  onChange={(nextValue) => {
                    setRecoveryConfirm(nextValue);
                    setRecoveryError("");
                  }}
                  visible={showRecoveryConfirm}
                  onToggleVisible={() => setShowRecoveryConfirm((current) => !current)}
                  autoComplete="new-password"
                  disabled={recoveryBusy}
                />
              )}

              <RequirementList
                passcode={recoveryNew}
                confirmation={recoveryConfirm}
                showConfirmation
                type={passcodeType}
              />

              {recoveryError && (
                <p className="security-passcode-alert" role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{recoveryError}</span>
                </p>
              )}

              <button
                type="submit"
                className="security-passcode-primary"
                disabled={
                  recoveryBusy || !recoveryPassword || !recoveryNew || !recoveryConfirm
                }
              >
                {recoveryBusy ? (
                  <>
                    <Loader size={16} className="security-passcode-spin" aria-hidden="true" />
                    Resetting…
                  </>
                ) : (
                  <>
                    <Lock size={16} aria-hidden="true" />
                    Reset Security Passcode
                  </>
                )}
              </button>
            </form>
          )}

          <div className="security-passcode-footer">
            <button
              type="button"
              className="security-passcode-signout"
              onClick={handleSignOut}
              disabled={signingOut || recoveryBusy || checking}
            >
              {signingOut ? (
                <Loader size={14} className="security-passcode-spin" aria-hidden="true" />
              ) : (
                <LogOut size={14} aria-hidden="true" />
              )}
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
 
        </div>
      </div>
      <ConfirmDialog
        open={signOutConfirmOpen}
        title="Sign out?"
        message="You will be signed out of HRIS and returned to the login page."
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        danger
        busy={signingOut}
        onConfirm={async () => {
          setSignOutConfirmOpen(false);
          await confirmSignOut();
        }}
        onCancel={() => setSignOutConfirmOpen(false)}
      />
    </div>
  );
}
