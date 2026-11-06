import { useState } from "react";
import {
  Mail,
  MailCheck,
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
} from "lucide-react";

import { changePassword } from "../api/accountApi";
import { requestLoginEmailChange } from "../api/loginEmailApi";
import { useAccount } from "../context/account";

import "../styles/pages/Settings.css";

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PASSWORD_RULES = [
  { key: "length", label: "8 Chars", test: (value) => value.length >= 8 },
  { key: "uppercase", label: "A-Z", test: (value) => /[A-Z]/.test(value) },
  { key: "lowercase", label: "a-z", test: (value) => /[a-z]/.test(value) },
  { key: "number", label: "0-9", test: (value) => /[0-9]/.test(value) },
  { key: "special", label: "@#$%^&*!", test: (value) => /[@#$%^&*!]/.test(value) },
];

function checkPassword(value) {
  return PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(value) }));
}

function passwordStrength(score) {
  if (score === 0) return "";
  if (score <= 2) return "Weak";
  if (score <= 4) return "Medium";
  return "Strong";
}

export default function AccountSecurity() {
  const { account } = useAccount();
  const currentEmail = account?.email || "";

  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [changePasswordCurrent, setChangePasswordCurrent] = useState("");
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

  const [changeEmailOpen, setChangeEmailOpen] = useState(false);
  const [changeEmailNew, setChangeEmailNew] = useState("");
  const [changeEmailConfirm, setChangeEmailConfirm] = useState("");
  const [changeEmailErrors, setChangeEmailErrors] = useState({});
  const [changeEmailProcessing, setChangeEmailProcessing] = useState(false);
  const [changeEmailPending, setChangeEmailPending] = useState("");

  const passwordChecks = checkPassword(changePasswordNew);
  const passwordScore = passwordChecks.filter((rule) => rule.met).length;
  const strength = passwordStrength(passwordScore);

  const handleChangePasswordField = (field) => (event) => {
    const { value } = event.target;
    if (field === "current") setChangePasswordCurrent(value);
    if (field === "new") setChangePasswordNew(value);
    if (field === "confirm") setChangePasswordConfirm(value);
    setChangePasswordErrors((previous) => ({ ...previous, [field]: undefined, general: undefined }));
  };

  const toggleChangePasswordShow = (field) =>
    setChangePasswordShow((previous) => ({ ...previous, [field]: !previous[field] }));

  const openChangePassword = () => {
    setChangePasswordErrors({});
    setChangePasswordProcessing(false);
    setChangePasswordShow({ current: false, new: false, confirm: false });
    setChangePasswordCurrent("");
    setChangePasswordNew("");
    setChangePasswordConfirm("");
    setChangePasswordOpen(true);
  };

  const resetChangePasswordFields = () => {
    setChangePasswordCurrent("");
    setChangePasswordNew("");
    setChangePasswordConfirm("");
    setChangePasswordShow({ current: false, new: false, confirm: false });
  };

  const closeChangePassword = () => {
    if (changePasswordProcessing) return;
    setChangePasswordOpen(false);
    setChangePasswordErrors({});
    resetChangePasswordFields();
  };

  const handleChangePasswordSubmit = async (event) => {
    event.preventDefault();
    if (changePasswordProcessing) return;

    const checks = checkPassword(changePasswordNew);
    const newErrors = {};
    if (!changePasswordCurrent.trim()) {
      newErrors.current = "Enter your current password.";
    }
    if (!changePasswordNew.trim()) {
      newErrors.new = "Enter a new password.";
    } else if (!checks.every((rule) => rule.met)) {
      newErrors.new = "New password does not meet all the requirements below.";
    }
    if (!changePasswordConfirm.trim()) {
      newErrors.confirm = "Confirm the new password.";
    } else if (changePasswordNew !== changePasswordConfirm) {
      newErrors.confirm = "New password and confirmation do not match.";
    }
    if (changePasswordNew && changePasswordCurrent && changePasswordNew === changePasswordCurrent) {
      newErrors.new = "New password must be different from your current password.";
    }
    setChangePasswordErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setChangePasswordProcessing(true);
    try {
      await changePassword({
        currentPassword: changePasswordCurrent,
        newPassword: changePasswordNew,
      });
      setChangePasswordProcessing(false);
      setChangePasswordOpen(false);
      resetChangePasswordFields();
      setChangePasswordSaved(true);
      setTimeout(() => setChangePasswordSaved(false), 4000);
    } catch (err) {
      setChangePasswordProcessing(false);
      resetChangePasswordFields();
      if (err.code === "missing_endpoint") {
        setChangePasswordErrors({
          general: "Password change cannot be completed right now. Please contact your administrator.",
        });
      } else if (err.code === "auth_error") {
        setChangePasswordErrors({ current: err.message || "Current password is incorrect." });
      } else {
        setChangePasswordErrors({ general: err.message || "Password change failed. Please try again." });
      }
    }
  };

  const openChangeEmail = () => {
    setChangeEmailErrors({});
    setChangeEmailProcessing(false);
    setChangeEmailPending("");
    setChangeEmailNew("");
    setChangeEmailConfirm("");
    setChangeEmailOpen(true);
  };

  const resetChangeEmailFields = () => {
    setChangeEmailNew("");
    setChangeEmailConfirm("");
  };

  const closeChangeEmail = () => {
    if (changeEmailProcessing) return;
    setChangeEmailOpen(false);
    setChangeEmailErrors({});
    resetChangeEmailFields();
  };

  const handleChangeEmailField = (field) => (event) => {
    const { value } = event.target;
    if (field === "newEmail") setChangeEmailNew(value);
    if (field === "confirm") setChangeEmailConfirm(value);
    setChangeEmailErrors((previous) => ({ ...previous, [field]: undefined, general: undefined }));
  };

  const handleChangeEmailSubmit = async (event) => {
    event.preventDefault();
    if (changeEmailProcessing) return;

    const next = changeEmailNew.trim();
    const current = currentEmail.trim();
    const errors = {};
    if (!next) {
      errors.newEmail = "Enter the new email address.";
    } else if (!EMAIL_FORMAT.test(next)) {
      errors.newEmail = "Enter a valid email address.";
    } else if (next.toLowerCase() === current.toLowerCase()) {
      errors.newEmail = "That is already your login email.";
    }
    if (!changeEmailConfirm.trim()) {
      errors.confirm = "Confirm the new email address.";
    } else if (next && changeEmailConfirm.trim().toLowerCase() !== next.toLowerCase()) {
      errors.confirm = "The email addresses do not match.";
    }
    setChangeEmailErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setChangeEmailProcessing(true);
    try {
      const result = await requestLoginEmailChange({ newEmail: next });
      setChangeEmailProcessing(false);
      setChangeEmailOpen(false);
      resetChangeEmailFields();
      setChangeEmailPending(result.pendingEmail || next);
      setTimeout(() => setChangeEmailPending(""), 9000);
    } catch (err) {
      setChangeEmailProcessing(false);
      if (err.code === "missing_endpoint") {
        setChangeEmailErrors({
          general: "Changing your login email is not yet supported.",
        });
      } else if (err.code === "auth_error") {
        setChangeEmailErrors({
          general: err.message || "Your session has expired. Please sign in again.",
        });
      } else if (err.code === "conflict") {
        setChangeEmailErrors({ newEmail: err.message || "That email address is already in use." });
      } else {
        setChangeEmailErrors({
          general: err.message || "Couldn't request the email change. Please try again.",
        });
      }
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
              <p>{currentEmail || "No email on file"}</p>
              <div className="settings-security-badge-row">
                <span className="settings-security-badge">
                  <CheckCircle size={12} />
                  Verified sign-in address
                </span>
              </div>
            </div>
            <button
              type="button"
              className="settings-security-outline-btn"
              onClick={openChangeEmail}
            >
              <Mail size={14} />
              Change Login Email
            </button>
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

        {changeEmailPending && (
          <span className="settings-security-pending" role="status">
            <MailCheck size={14} />
            Verification requested for {changeEmailPending}. Your login email stays unchanged until you confirm it.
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

            <p className="profile-modal-description">
              Enter your current password, then choose a new one. You will stay signed in.
            </p>

            <form onSubmit={handleChangePasswordSubmit} noValidate>
              <div className="profile-modal-body">
                <div className="profile-form-group">
                  <label htmlFor="changeCurrentPassword">Current Password</label>
                  <div className={`profile-input-wrapper${changePasswordErrors.current ? " is-invalid" : ""}`}>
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
                        style={{ width: `${(passwordScore / PASSWORD_RULES.length) * 100}%` }}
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
                Your password is sent only to the server to be verified and updated. It is never stored in this browser.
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
          </section>
        </div>
      )}

      {changeEmailOpen && (
        <div className="profile-modal-backdrop" onMouseDown={closeChangeEmail}>
          <section
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-email-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="profile-modal-header">
              <div className="profile-modal-title-row">
                <span className="profile-modal-icon">
                  <Mail size={18} />
                </span>
                <h2 id="change-email-title">Change Login Email</h2>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                aria-label="Close dialog"
                onClick={closeChangeEmail}
                disabled={changeEmailProcessing}
              >
                <X size={18} />
              </button>
            </div>

            <p className="profile-modal-description">
              Your login email is the address you sign in with. We will send a verification link to the new address before it replaces{" "}
              <strong>{currentEmail || "your current email"}</strong>.
            </p>

            <form onSubmit={handleChangeEmailSubmit} noValidate>
              <div className="profile-modal-body">
                <div className="profile-form-group">
                  <label htmlFor="changeNewEmail">New Email Address</label>
                  <div className={`profile-input-wrapper${changeEmailErrors.newEmail ? " is-invalid" : ""}`}>
                    <Mail size={16} className="profile-input-icon" />
                    <input
                      id="changeNewEmail"
                      type="email"
                      value={changeEmailNew}
                      onChange={handleChangeEmailField("newEmail")}
                      placeholder="Enter the new email address"
                      autoComplete="email"
                      autoFocus
                      disabled={changeEmailProcessing}
                    />
                  </div>
                  {changeEmailErrors.newEmail && (
                    <span className="profile-field-error">{changeEmailErrors.newEmail}</span>
                  )}
                </div>

                <div className="profile-form-group">
                  <label htmlFor="changeConfirmEmail">Confirm New Email Address</label>
                  <div className={`profile-input-wrapper${changeEmailErrors.confirm ? " is-invalid" : ""}`}>
                    <Mail size={16} className="profile-input-icon" />
                    <input
                      id="changeConfirmEmail"
                      type="email"
                      value={changeEmailConfirm}
                      onChange={handleChangeEmailField("confirm")}
                      placeholder="Re-enter the new email address"
                      autoComplete="email"
                      disabled={changeEmailProcessing}
                    />
                  </div>
                  {changeEmailErrors.confirm && (
                    <span className="profile-field-error">{changeEmailErrors.confirm}</span>
                  )}
                </div>
              </div>

              {changeEmailErrors.general && (
                <div className="profile-modal-error" role="alert">
                  <AlertCircle size={15} />
                  {changeEmailErrors.general}
                </div>
              )}

              <p className="profile-modal-notice">
                Your login email does not change until the new address is verified and you confirm the change.
              </p>

              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="profile-cancel-btn"
                  onClick={closeChangeEmail}
                  disabled={changeEmailProcessing}
                >
                  Cancel
                </button>
                <button type="submit" className="profile-save-btn" disabled={changeEmailProcessing}>
                  {changeEmailProcessing ? (
                    <>
                      <Loader2 size={16} className="profile-spin" />
                      Requesting…
                    </>
                  ) : (
                    <>
                      <MailCheck size={16} />
                      Request Email Change
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
