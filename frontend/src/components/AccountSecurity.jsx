import { useEffect, useRef, useState } from "react";
import {
  Mail,
  Lock,
  KeyRound,
  Check,
  Circle,
  X,
  AlertCircle,
  Loader2,
  CheckCircle,
  Eye,
  EyeOff,
  ArrowLeft,
} from "lucide-react";

import {
  changePassword,
  requestPasswordChangeOtp,
  verifyPasswordChangeOtp,
} from "../api/accountApi";
import { useAccount } from "../context/account";
import {
  isPasswordValid,
  passwordRequirementChecks,
  passwordStrength,
  passwordStrengthPercent,
} from "../utils/passwordRules";

import "../styles/pages/Settings.css";

const OTP_RESEND_SECONDS = 60;
const OTP_LENGTH = 6;

function maskEmail(email) {
  const [local, domain] = String(email || "").split("@");
  if (!local || !domain) return "your registered email";
  const visible = local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

function StepIndicator({ step }) {
  return (
    <div className="profile-step-indicator">
      <span className="profile-step-pips" aria-hidden="true">
        <span className={`profile-step-pip${step >= 1 ? " is-current" : ""}`} />
        <span className={`profile-step-pip${step >= 2 ? " is-current" : ""}`} />
      </span>
      <span className="profile-step-label">Step {step} of 2</span>
    </div>
  );
}

// Six separate boxes with auto-advance, backspace navigation and whole-code
// paste. Deliberately local to this dialog: the passcode PinInput has its own
// lock/reveal affordances and belongs to a different workflow.
function OtpBoxes({ value, onChange, disabled, invalid, autoFocus }) {
  const boxesRef = useRef([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, index) => value[index] || "");

  const focusBox = (index) => boxesRef.current[index]?.focus();

  const setDigit = (index, raw) => {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, OTP_LENGTH));
    if (digit && index < OTP_LENGTH - 1) focusBox(index + 1);
  };

  const handleKeyDown = (index, event) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      const next = digits.slice();
      next[index - 1] = "";
      onChange(next.join("").slice(0, OTP_LENGTH));
      focusBox(index - 1);
      event.preventDefault();
    } else if (event.key === "ArrowLeft" && index > 0) {
      focusBox(index - 1);
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      focusBox(index + 1);
    }
  };

  const handlePaste = (event) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    onChange(pasted);
    focusBox(Math.min(pasted.length, OTP_LENGTH - 1));
    event.preventDefault();
  };

  return (
    <div
      className={`profile-otp-boxes${invalid ? " is-invalid" : ""}`}
      role="group"
      aria-label="6-digit verification code"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => { boxesRef.current[index] = element; }}
          id={index === 0 ? "changeOtp" : undefined}
          className="profile-otp-box"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={digit}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          aria-label={`Digit ${index + 1} of 6`}
          onChange={(event) => setDigit(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  );
}

export default function AccountSecurity() {
  const { account } = useAccount();
  const currentEmail = account?.email || "";

  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  // "credentials" is only the password proof that sends the code. The two
  // rendered steps are "otp" (Step 1) and "newPassword" (Step 2).
  const [changePasswordStep, setChangePasswordStep] = useState("credentials");
  const [changePasswordCurrent, setChangePasswordCurrent] = useState("");
  const [changePasswordOtp, setChangePasswordOtp] = useState("");
  const [changePasswordNew, setChangePasswordNew] = useState("");
  const [changePasswordConfirm, setChangePasswordConfirm] = useState("");
  const [changePasswordShow, setChangePasswordShow] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [changePasswordErrors, setChangePasswordErrors] = useState({});
  const [changePasswordProcessing, setChangePasswordProcessing] = useState(false);
  const [changePasswordSaved, setChangePasswordSaved] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  // The password and the server-issued authorization token are re-sent on the
  // final save. Keep both out of React state once the code has been verified.
  const verifiedPasswordRef = useRef("");
  const passwordAuthTokenRef = useRef("");

  // Mirrors the server's 60-second resend cooldown so the button is not a dead
  // end; the server still enforces the real limit.
  const cooldownActive = otpCooldown > 0;
  useEffect(() => {
    if (!cooldownActive) return undefined;
    const timer = setInterval(() => setOtpCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldownActive]);

  // Same policy as registration and the reset-link page
  // (utils/passwordRules.js) — this dialog used to carry its own copy.
  const passwordChecks = passwordRequirementChecks(changePasswordNew);
  const strength = passwordStrength(changePasswordNew);
  const strengthPercent = passwordStrengthPercent(changePasswordNew);

  const handleChangePasswordField = (field) => (event) => {
    const { value } = event.target;
    if (field === "current") setChangePasswordCurrent(value);
    if (field === "new") setChangePasswordNew(value);
    if (field === "confirm") setChangePasswordConfirm(value);
    setChangePasswordErrors((previous) => ({ ...previous, [field]: undefined, general: undefined }));
  };

  const handleOtpChange = (value) => {
    setChangePasswordOtp(value);
    setChangePasswordErrors((previous) => ({ ...previous, otp: undefined, general: undefined }));
  };

  const toggleChangePasswordShow = (field) =>
    setChangePasswordShow((previous) => ({ ...previous, [field]: !previous[field] }));

  const clearSecretValues = () => {
    verifiedPasswordRef.current = "";
    passwordAuthTokenRef.current = "";
    setChangePasswordCurrent("");
    setChangePasswordOtp("");
    setChangePasswordNew("");
    setChangePasswordConfirm("");
    setChangePasswordShow({ current: false, new: false, confirm: false });
  };

  const openChangePassword = () => {
    setChangePasswordErrors({});
    setChangePasswordProcessing(false);
    setChangePasswordStep("credentials");
    setOtpCooldown(0);
    clearSecretValues();
    setChangePasswordOpen(true);
  };

  const closeChangePassword = () => {
    if (changePasswordProcessing) return;
    setChangePasswordOpen(false);
    setChangePasswordErrors({});
    setOtpCooldown(0);
    clearSecretValues();
  };

  const handleRequestOtp = async (event) => {
    event.preventDefault();
    if (changePasswordProcessing) return;
    if (!changePasswordCurrent.trim()) {
      setChangePasswordErrors({ current: "Enter your current password." });
      return;
    }

    // On the OTP step the input is gone, so resend reuses the value kept in the
    // ref (the server re-checks it every time).
    const currentPassword = verifiedPasswordRef.current || changePasswordCurrent;
    setChangePasswordProcessing(true);
    try {
      await requestPasswordChangeOtp({ currentPassword });
      verifiedPasswordRef.current = currentPassword;
      setChangePasswordCurrent("");
      setChangePasswordOtp("");
      setChangePasswordErrors({});
      setOtpCooldown(OTP_RESEND_SECONDS);
      setChangePasswordStep("otp");
    } catch (err) {
      if (err.code === "auth_error" && changePasswordStep === "credentials") {
        setChangePasswordErrors({ current: err.message || "Current password is incorrect." });
      } else {
        setChangePasswordErrors({ general: err.message || "Could not send the verification code." });
      }
    } finally {
      setChangePasswordProcessing(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    if (changePasswordProcessing) return;
    if (!/^\d{6}$/.test(changePasswordOtp)) {
      setChangePasswordErrors({ otp: "Enter the 6-digit code from your email." });
      return;
    }

    setChangePasswordProcessing(true);
    try {
      const verified = await verifyPasswordChangeOtp({ otp: changePasswordOtp });
      if (!verified?.authToken) throw new Error("Verification response was incomplete.");
      // The code is consumed server-side; only this short-lived token remains.
      passwordAuthTokenRef.current = verified.authToken;
      setChangePasswordOtp("");
      setChangePasswordErrors({});
      setChangePasswordStep("newPassword");
    } catch (err) {
      if (err.code === "auth_error") {
        setChangePasswordErrors({ general: err.message || "Your session expired. Please sign in again." });
      } else {
        setChangePasswordErrors({ otp: err.message || "Could not verify the code." });
      }
    } finally {
      setChangePasswordProcessing(false);
    }
  };

  // Verification consumes the code, so there is nothing to go back *to*.
  // Discard the token and restart at the password proof for a fresh code.
  const handleBackToOtp = () => {
    if (changePasswordProcessing) return;
    clearSecretValues();
    setChangePasswordStep("credentials");
    setOtpCooldown(0);
    setChangePasswordErrors({
      general: "Your code was already used. Confirm your password to get a new one.",
    });
  };

  const handleChangePasswordSubmit = async (event) => {
    event.preventDefault();
    if (changePasswordProcessing) return;

    const newErrors = {};
    if (!changePasswordNew.trim()) {
      newErrors.new = "Enter a new password.";
    } else if (!isPasswordValid(changePasswordNew)) {
      newErrors.new = "New password does not meet all the requirements below.";
    }
    if (!changePasswordConfirm.trim()) {
      newErrors.confirm = "Confirm the new password.";
    } else if (changePasswordNew !== changePasswordConfirm) {
      newErrors.confirm = "New password and confirmation do not match.";
    }
    if (changePasswordNew && changePasswordNew === verifiedPasswordRef.current) {
      newErrors.new = "New password must be different from your current password.";
    }
    if (!passwordAuthTokenRef.current) {
      setChangePasswordErrors({ general: "Verify the code sent to your email first." });
      return;
    }
    setChangePasswordErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setChangePasswordProcessing(true);
    try {
      await changePassword({
        currentPassword: verifiedPasswordRef.current,
        authToken: passwordAuthTokenRef.current,
        newPassword: changePasswordNew,
      });
      setChangePasswordOpen(false);
      clearSecretValues();
      setChangePasswordStep("credentials");
      setOtpCooldown(0);
      setChangePasswordSaved(true);
      setTimeout(() => setChangePasswordSaved(false), 4000);
    } catch (err) {
      const message = err.message || "Password change failed. Please try again.";
      if (err.code === "missing_endpoint") {
        setChangePasswordErrors({
          general: "Password change cannot be completed right now. Please contact your administrator.",
        });
      } else if (/verification|expired|code/i.test(message)) {
        // The single-use token is gone (expired or replayed): only the password
        // proof can mint a new one, so restart there.
        clearSecretValues();
        setChangePasswordStep("credentials");
        setOtpCooldown(0);
        setChangePasswordErrors({ general: "Verification expired. Confirm your password to get a new code." });
      } else {
        setChangePasswordErrors({ general: message });
      }
    } finally {
      setChangePasswordProcessing(false);
    }
  };

  return (
    <>
      <section className="settings-security-section">
        <div className="settings-security-section-header">
          <h3>Login Credentials</h3>
          <p>Credentials used to sign in to your HRIS account.</p>
        </div>

        <div className="settings-security-rows">
          <div className="settings-security-row">
            <span className="settings-security-row-icon" aria-hidden="true">
              <Mail size={16} />
            </span>
            <div className="settings-security-row-text">
              <h4>Login Email</h4>
              <div className="settings-security-email-line">
                <span className="settings-security-email-address">
                  {currentEmail || "No email on file"}
                </span>
                <span className="settings-security-badge">
                  <CheckCircle size={12} aria-hidden="true" />
                  Verified
                </span>
              </div>
              <p>Your verified email address is used for account identification and HRIS sign-in.</p>
            </div>
          </div>

          <div className="settings-security-row">
            <span className="settings-security-row-icon" aria-hidden="true">
              <Lock size={16} />
            </span>
            <div className="settings-security-row-text">
              <h4>Account Password</h4>
              <p>Controls your HRIS sign-in password. This is different from the Security Passcode.</p>
            </div>
            <button
              type="button"
              className="settings-security-outline-btn"
              onClick={openChangePassword}
            >
              <KeyRound size={14} />
              Change Password
            </button>
          </div>
        </div>

        {changePasswordSaved && (
          <span className="settings-security-inline-success" role="status">
            <CheckCircle size={14} />
            Password updated
          </span>
        )}
      </section>

      {changePasswordOpen && (
        <div className="profile-modal-backdrop" onMouseDown={closeChangePassword}>
          <section
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="profile-modal-header">
              <div className="profile-modal-title-row">
                <span className="profile-modal-icon">
                  <KeyRound size={18} />
                </span>
                <h2 id="change-password-title">Change Password</h2>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                aria-label="Close dialog"
                onClick={closeChangePassword}
                disabled={changePasswordProcessing}
              >
                <X size={18} />
              </button>
            </div>

            {changePasswordStep === "credentials" ? (
              <>
                <p className="profile-modal-description">
                  First, confirm your current password. We will email a one-time code to your
                  registered address before a new password can be set.
                </p>
                <form onSubmit={handleRequestOtp} noValidate>
                  <div className="profile-modal-body">
                    <div className="profile-form-group">
                      <label htmlFor="changeCurrentPassword">Current Password</label>
                      <div className="profile-input-wrapper">
                        <Lock size={16} className="profile-input-icon" />
                        <input
                          id="changeCurrentPassword"
                          type={changePasswordShow.current ? "text" : "password"}
                          value={changePasswordCurrent}
                          onChange={handleChangePasswordField("current")}
                          placeholder="Enter current password"
                          autoComplete="current-password"
                          autoFocus
                          disabled={changePasswordProcessing}
                        />
                        <button
                          type="button"
                          className="profile-password-toggle"
                          onClick={() => toggleChangePasswordShow("current")}
                          aria-label={changePasswordShow.current ? "Hide current password" : "Show current password"}
                        >
                          {changePasswordShow.current ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {changePasswordErrors.current && (
                        <span className="profile-field-error">{changePasswordErrors.current}</span>
                      )}
                    </div>
                  </div>

                  {changePasswordErrors.general && (
                    <div className="profile-modal-error" role="alert">
                      <AlertCircle size={15} />
                      {changePasswordErrors.general}
                    </div>
                  )}

                  <p className="profile-modal-notice">
                    Your password is verified on the server. It is never stored in this browser.
                  </p>

                  <div className="profile-modal-actions">
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={closeChangePassword}
                      disabled={changePasswordProcessing}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="profile-save-btn" disabled={changePasswordProcessing}>
                      {changePasswordProcessing ? (
                        <>
                          <Loader2 size={16} className="profile-spin" />
                          Sending…
                        </>
                      ) : (
                        <>
                          <Mail size={16} />
                          Send verification code
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </>
            ) : changePasswordStep === "otp" ? (
              <>
                {/* STEP 1: EMAIL OTP VERIFICATION — no password fields here */}
                <StepIndicator step={1} />
                <p className="profile-modal-description">
                  We sent a verification code to <strong className="profile-masked-email">{maskEmail(currentEmail)}</strong>.
                  Enter the six digits below within 5 minutes to continue.
                </p>
                <form onSubmit={handleVerifyOtp} noValidate>
                  <div className="profile-modal-body">
                    <div className="profile-form-group">
                      <label htmlFor="changeOtp">Verification Code</label>
                      <OtpBoxes
                        value={changePasswordOtp}
                        onChange={handleOtpChange}
                        disabled={changePasswordProcessing}
                        invalid={Boolean(changePasswordErrors.otp)}
                        autoFocus
                      />
                      {changePasswordErrors.otp && (
                        <span className="profile-field-error" role="alert">
                          <AlertCircle size={13} aria-hidden="true" />
                          {changePasswordErrors.otp}
                        </span>
                      )}
                      <button
                        type="button"
                        className="profile-resend-btn"
                        onClick={handleRequestOtp}
                        disabled={changePasswordProcessing || otpCooldown > 0}
                      >
                        {otpCooldown > 0 ? `Resend available in ${otpCooldown}s` : "Resend code"}
                      </button>
                    </div>
                  </div>

                  {changePasswordErrors.general && (
                    <div className="profile-modal-error" role="alert">
                      <AlertCircle size={15} />
                      {changePasswordErrors.general}
                    </div>
                  )}

                  <div className="profile-modal-actions">
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={closeChangePassword}
                      disabled={changePasswordProcessing}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="profile-save-btn" disabled={changePasswordProcessing}>
                      {changePasswordProcessing ? (
                        <>
                          <Loader2 size={16} className="profile-spin" />
                          Verifying…
                        </>
                      ) : (
                        <>
                          <CheckCircle size={16} />
                          Verify &amp; Continue
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                {/* STEP 2: SET NEW PASSWORD — only rendered after server verification */}
                <StepIndicator step={2} />
                <p className="profile-modal-description">
                  Your email code is confirmed. Choose a new password for your HRIS account.
                </p>
                <form onSubmit={handleChangePasswordSubmit} noValidate>
                  <div className="profile-modal-body">
                    <div className="profile-form-group">
                      <label htmlFor="changeNewPassword">New Password</label>
                      <div className={`profile-input-wrapper${changePasswordErrors.new ? " is-invalid" : ""}`}>
                        <Lock size={16} className="profile-input-icon" />
                        <input
                          id="changeNewPassword"
                          type={changePasswordShow.new ? "text" : "password"}
                          value={changePasswordNew}
                          onChange={handleChangePasswordField("new")}
                          placeholder="Enter new password"
                          autoComplete="new-password"
                          autoFocus
                          disabled={changePasswordProcessing}
                        />
                        <button
                          type="button"
                          className="profile-password-toggle"
                          onClick={() => toggleChangePasswordShow("new")}
                          aria-label={changePasswordShow.new ? "Hide new password" : "Show new password"}
                        >
                          {changePasswordShow.new ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {changePasswordErrors.new && (
                        <span className="profile-field-error">{changePasswordErrors.new}</span>
                      )}
                      <div className="profile-password-strength">
                        <div className="profile-strength-header">
                          <span>Password Strength</span>
                          <span className={`profile-strength-text${strength ? ` strength-${strength.toLowerCase()}` : ""}`}>
                            {strength}
                          </span>
                        </div>
                        <div className="profile-strength-bar">
                          <div
                            className={`profile-strength-progress${strength ? ` progress-${strength.toLowerCase()}` : ""}`}
                            style={{ width: `${strengthPercent}%` }}
                          />
                        </div>
                        <div className="profile-password-requirements">
                          {passwordChecks.map((rule) => (
                            <span
                              key={rule.key}
                              className={`profile-password-requirement${rule.met ? " requirement-valid" : ""}`}
                            >
                              {rule.met ? <Check size={14} /> : <Circle size={14} />}
                              {rule.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="profile-form-group">
                      <label htmlFor="changeConfirmPassword">Confirm New Password</label>
                      <div className={`profile-input-wrapper${changePasswordErrors.confirm ? " is-invalid" : ""}`}>
                        <Lock size={16} className="profile-input-icon" />
                        <input
                          id="changeConfirmPassword"
                          type={changePasswordShow.confirm ? "text" : "password"}
                          value={changePasswordConfirm}
                          onChange={handleChangePasswordField("confirm")}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                          disabled={changePasswordProcessing}
                        />
                        <button
                          type="button"
                          className="profile-password-toggle"
                          onClick={() => toggleChangePasswordShow("confirm")}
                          aria-label={changePasswordShow.confirm ? "Hide confirmation password" : "Show confirmation password"}
                        >
                          {changePasswordShow.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {changePasswordErrors.confirm && (
                        <span className="profile-field-error">{changePasswordErrors.confirm}</span>
                      )}
                    </div>
                  </div>

                  {changePasswordErrors.general && (
                    <div className="profile-modal-error" role="alert">
                      <AlertCircle size={15} />
                      {changePasswordErrors.general}
                    </div>
                  )}

                  <p className="profile-modal-notice">
                    Your new password takes effect immediately. Other signed-in devices will be
                    signed out.
                  </p>

                  <div className="profile-modal-actions">
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={handleBackToOtp}
                      disabled={changePasswordProcessing}
                    >
                      <ArrowLeft size={14} />
                      Back
                    </button>
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={closeChangePassword}
                      disabled={changePasswordProcessing}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="profile-save-btn" disabled={changePasswordProcessing}>
                      {changePasswordProcessing ? (
                        <>
                          <Loader2 size={16} className="profile-spin" />
                          Updating…
                        </>
                      ) : (
                        <>
                          <CheckCircle size={16} />
                          Update Password
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
