import { useState } from "react";
import {
  User,
  AtSign,
  Mail,
  MailCheck,
  Phone,
  Briefcase,
  Shield,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Save,
  Camera,
  CheckCircle,
  Check,
  Circle,
  Pencil,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import { updateAccount, changePassword } from "../api/accountApi";
import { requestLoginEmailChange } from "../api/loginEmailApi";
import { useAccount, displayNameOf } from "../context/account";
import "../styles/pages/ProfileSetting.css";

const EMPTY_PROFILE = {
  userName: "",
  firstName: "",
  middleName: "",
  lastName: "",
  email: "",
  phone: "",
  position: "",
  office: "",
};

const PHONE_PATTERN = /^[0-9+\-\s()]{7,20}$/;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,30}$/;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Email is not validated here: it is locked to the sign-in email, so the user
// cannot correct an error in it.
function validateProfile(profile) {
  const errors = {};
  if (!profile.userName.trim()) errors.userName = "Username is required.";
  else if (!USERNAME_PATTERN.test(profile.userName.trim())) {
    errors.userName = "Use 3-30 characters: letters, numbers, dot, underscore or hyphen.";
  }
  if (!profile.firstName.trim()) errors.firstName = "First name is required.";
  if (!profile.lastName.trim()) errors.lastName = "Last name is required.";
  if (profile.phone.trim() && !PHONE_PATTERN.test(profile.phone.trim())) {
    errors.phone = "Enter a valid contact number.";
  }
  return errors;
}

function sameProfile(a, b) {
  return Object.keys(EMPTY_PROFILE).every((key) => (a[key] || "") === (b[key] || ""));
}

// Password policy — mirrors the rules enforced by the Register page so both
// entry points agree on what a valid password is. Update both together.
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

export default function ProfileSetting() {
  const { account: loadedAccount, loading: loadingAccount, error: loadError, reload } = useAccount();
  const account = loadedAccount || EMPTY_PROFILE;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(EMPTY_PROFILE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveNotice, setSaveNotice] = useState(false);

  // Confirm-account-changes modal (Profile Information)
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  // Change-password modal (Account Security)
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

  // Change-login-email modal (Account Security). `changeEmailPending` only
  // records that a verification was requested — it never becomes the account
  // email here, and it is never persisted.
  const [changeEmailOpen, setChangeEmailOpen] = useState(false);
  const [changeEmailNew, setChangeEmailNew] = useState("");
  const [changeEmailConfirm, setChangeEmailConfirm] = useState("");
  const [changeEmailErrors, setChangeEmailErrors] = useState({});
  const [changeEmailProcessing, setChangeEmailProcessing] = useState(false);
  const [changeEmailPending, setChangeEmailPending] = useState("");

  const passwordChecks = checkPassword(changePasswordNew);
  const passwordScore = passwordChecks.filter((rule) => rule.met).length;
  const strength = passwordStrength(passwordScore);

  const handleProfileChange = (event) => {
    const { name, value } = event.target;
    setDraft((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
  };

  const handleChangePasswordField = (field) => (event) => {
    const { value } = event.target;
    if (field === "current") setChangePasswordCurrent(value);
    if (field === "new") setChangePasswordNew(value);
    if (field === "confirm") setChangePasswordConfirm(value);
    setChangePasswordErrors((previous) => ({ ...previous, [field]: undefined, general: undefined }));
  };

  const toggleChangePasswordShow = (field) =>
    setChangePasswordShow((previous) => ({ ...previous, [field]: !previous[field] }));

  const startEditing = () => {
    setDraft(account);
    setFieldErrors({});
    setSaveNotice(false);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (!sameProfile(draft, account)) {
      const discard = window.confirm("Discard unsaved changes to your account information?");
      if (!discard) return;
    }
    setDraft(account);
    setFieldErrors({});
    setEditing(false);
  };

  const handleSaveClick = (event) => {
    event.preventDefault();
    const errors = validateProfile(draft);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setConfirmError("");
    setCurrentPassword("");
    setShowCurrentPassword(false);
    setConfirmOpen(true);
  };

  const closeConfirm = () => {
    if (verifying) return;
    setConfirmOpen(false);
    setConfirmError("");
    setCurrentPassword("");
    setShowCurrentPassword(false);
  };

  const openChangePassword = () => {
    setChangePasswordErrors({});
    setChangePasswordProcessing(false);
    setChangePasswordShow({ current: false, new: false, confirm: false });
    setChangePasswordCurrent("");
    setChangePasswordNew("");
    setChangePasswordConfirm("");
    setChangePasswordOpen(true);
  };

  // Wipes every captured password. Called on close and after the request
  // settles so no secret lingers in component state.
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
      // Only a confirmed API response reaches here — never a simulated success.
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
    const current = (account.email || "").trim();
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
      // Request accepted. The address is NOT the login email yet — the backend
      // verifies it first, so nothing local is rewritten here.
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

  const handleConfirmSubmit = async (event) => {
    event.preventDefault();
    if (verifying) return;
    if (!currentPassword.trim()) {
      setConfirmError("Enter your current password to continue.");
      return;
    }

    setVerifying(true);
    setConfirmError("");
    try {
      const saved = await updateAccount({
        ...draft,
        currentPassword,
      });
      setDraft(saved);
      await reload();
      setEditing(false);
      setConfirmOpen(false);
      setSaveNotice(true);
      setTimeout(() => setSaveNotice(false), 4000);
    } catch (err) {
      setConfirmError(err.message || "Verification failed. No changes were saved.");
    } finally {
      setVerifying(false);
      setCurrentPassword("");
    }
  };

  const displayName = displayNameOf(account);

  return (
    <div className="profile-setting-page">

      {/* ==========================================
          PAGE HEADER
      ========================================== */}

      <div className="profile-setting-header">
        <div>
          <h1>Account Settings</h1>
          <p>Manage your personal information and security preferences.</p>
        </div>
        {editing && (
          <span className="profile-editing-badge">
            <Pencil size={13} />
            Editing
          </span>
        )}
      </div>


      {/* ==========================================
          MAIN LAYOUT
      ========================================== */}

      <div className="profile-setting-layout">


        {/* ==========================================
            LEFT — PROFILE SUMMARY
        ========================================== */}

        <div className="profile-summary-card">

          <div className="profile-summary-avatar">
            <img src={dotrLogo} alt="DOTr logo" className="profile-summary-logo" />
            <button type="button" className="profile-summary-camera" aria-label="Change photo">
              <Camera size={14} />
            </button>
          </div>

          <h3 className="profile-summary-name">
            {displayName}
          </h3>

          <p className="profile-summary-role">
            {account.position || ""}
          </p>

          <div className="profile-summary-divider" />

          <div className="profile-summary-meta">
            <div className="profile-summary-meta-item">
              <Mail size={14} />
              <span>{account.email || ""}</span>
            </div>
            <div className="profile-summary-meta-item">
              <Phone size={14} />
              <span>{account.phone || ""}</span>
            </div>
          </div>

        </div>


        {/* ==========================================
            RIGHT — SETTINGS FORMS
        ========================================== */}

        <div className="profile-setting-panels">


          {/* ==========================================
              PROFILE INFORMATION
          ========================================== */}

          <div className="profile-setting-card">

            <div className="profile-setting-card-header">
              <div className="profile-setting-section-icon">
                <User size={18} />
              </div>
              <div>
                <h2>Profile Information</h2>
                <p>
                  {editing
                    ? "Update your permitted account details, then save."
                    : "Your government account details. Read-only until you choose to edit."}
                </p>
              </div>
            </div>

            {loadingAccount ? (
              <div className="profile-setting-status">
                <Loader2 size={16} className="profile-spin" />
                Loading account information…
              </div>
            ) : loadError ? (
              <div className="profile-setting-status profile-setting-status--error">
                <AlertCircle size={16} />
                {loadError}
              </div>
            ) : (
              <form
                className="profile-setting-form"
                onSubmit={handleSaveClick}
              >
                <div className={`profile-form-grid${editing ? "" : " is-readonly"}`}>

                  {/* USERNAME — full width */}
                  <div className="profile-form-group profile-form-full">
                    <label htmlFor="userName">Username</label>
                    <div className="profile-input-wrapper">
                      <AtSign size={16} className="profile-input-icon" />
                      <input
                        id="userName"
                        name="userName"
                        type="text"
                        value={editing ? draft.userName : account.userName}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        autoComplete="username"
                        placeholder=""
                      />
                    </div>
                    {fieldErrors.userName && (
                      <span className="profile-field-error">{fieldErrors.userName}</span>
                    )}
                  </div>

                  {/* FIRST NAME */}
                  <div className="profile-form-group">
                    <label htmlFor="firstName">First Name</label>
                    <div className="profile-input-wrapper">
                      <User size={16} className="profile-input-icon" />
                      <input
                        id="firstName"
                        name="firstName"
                        type="text"
                        value={editing ? draft.firstName : account.firstName}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                    {fieldErrors.firstName && (
                      <span className="profile-field-error">{fieldErrors.firstName}</span>
                    )}
                  </div>

                  {/* MIDDLE NAME */}
                  <div className="profile-form-group">
                    <label htmlFor="middleName">Middle Name</label>
                    <div className="profile-input-wrapper">
                      <User size={16} className="profile-input-icon" />
                      <input
                        id="middleName"
                        name="middleName"
                        type="text"
                        value={editing ? draft.middleName : account.middleName}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                  </div>

                  {/* LAST NAME */}
                  <div className="profile-form-group">
                    <label htmlFor="lastName">Last Name</label>
                    <div className="profile-input-wrapper">
                      <User size={16} className="profile-input-icon" />
                      <input
                        id="lastName"
                        name="lastName"
                        type="text"
                        value={editing ? draft.lastName : account.lastName}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                    {fieldErrors.lastName && (
                      <span className="profile-field-error">{fieldErrors.lastName}</span>
                    )}
                  </div>

                  {/* EMAIL — locked to the sign-in email */}
                  <div className="profile-form-group">
                    <label htmlFor="email">Email Address</label>
                    <div className="profile-input-wrapper is-locked">
                      <Mail size={16} className="profile-input-icon" />
                      <input
                        id="email"
                        name="email"
                        type="email"
                        value={account.email}
                        readOnly
                        tabIndex={-1}
                        aria-readonly="true"
                        title="This is the email address you signed in with. Contact IT support to change it."
                        placeholder=""
                      />
                    </div>
                  </div>

                  {/* PHONE */}
                  <div className="profile-form-group">
                    <label htmlFor="phone">Contact Number</label>
                    <div className="profile-input-wrapper">
                      <Phone size={16} className="profile-input-icon" />
                      <input
                        id="phone"
                        name="phone"
                        type="text"
                        value={editing ? draft.phone : account.phone}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                    {fieldErrors.phone && (
                      <span className="profile-field-error">{fieldErrors.phone}</span>
                    )}
                  </div>

                  {/* POSITION */}
                  <div className="profile-form-group">
                    <label htmlFor="position">Position</label>
                    <div className="profile-input-wrapper">
                      <Briefcase size={16} className="profile-input-icon" />
                      <input
                        id="position"
                        name="position"
                        type="text"
                        value={editing ? draft.position : account.position}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                  </div>

                </div>

                <div className="profile-setting-card-footer">
                  {saveNotice && (
                    <span className="profile-save-success">
                      <CheckCircle size={15} />
                      Changes saved
                    </span>
                  )}
                  {!editing ? (
                    <button type="button" className="profile-edit-btn" onClick={startEditing}>
                      <Pencil size={15} />
                      Edit Information
                    </button>
                  ) : (
                    <>
                      <button type="button" className="profile-cancel-btn" onClick={cancelEditing}>
                        Cancel
                      </button>
                      <button type="submit" className="profile-save-btn">
                        <Save size={16} />
                        Save Changes
                      </button>
                    </>
                  )}
                </div>
              </form>
            )}

          </div>


          {/* ==========================================
              ACCOUNT SECURITY
          ========================================== */}

          <div className="profile-setting-card">

            <div className="profile-setting-card-header">
              <div className="profile-setting-section-icon security-icon">
                <Shield size={18} />
              </div>
              <div>
                <h2>Account Security</h2>
                <p>Manage your password and account protection.</p>
              </div>
            </div>

            <div className="profile-setting-form">
              <div className="profile-security-rows">

                <div className="profile-security-row">
                  <span className="profile-security-row-icon">
                    <Mail size={18} />
                  </span>
                  <div className="profile-security-row-text">
                    <h3>Login Email</h3>
                    <p>
                      Signed in as {account.email || "no email on file"}. Changing it
                      requires verifying the new address.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="profile-save-btn security-btn"
                    onClick={openChangeEmail}
                  >
                    <Mail size={16} />
                    Change Login Email
                  </button>
                </div>

                <div className="profile-security-row">
                  <span className="profile-security-row-icon">
                    <Lock size={18} />
                  </span>
                  <div className="profile-security-row-text">
                    <h3>Password</h3>
                    <p>Change your password to help keep your account secure.</p>
                  </div>
                  <button
                    type="button"
                    className="profile-save-btn security-btn"
                    onClick={openChangePassword}
                  >
                    <KeyRound size={16} />
                    Change Password
                  </button>
                </div>

              </div>

              {changePasswordSaved && (
                <span className="profile-save-success profile-security-notice" role="status">
                  <CheckCircle size={15} />
                  Password updated
                </span>
              )}

              {changeEmailPending && (
                <span className="profile-security-pending" role="status">
                  <MailCheck size={15} />
                  Verification requested for {changeEmailPending}. Your login email
                  stays unchanged until you confirm it.
                </span>
              )}
            </div>

          </div>

        </div>

      </div>


      {/* ==========================================
          CONFIRM ACCOUNT CHANGES MODAL
      ========================================== */}

      {confirmOpen && (
        <div className="profile-modal-backdrop" onMouseDown={closeConfirm}>
          <section
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-changes-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="profile-modal-header">
              <div className="profile-modal-title-row">
                <span className="profile-modal-icon">
                  <Lock size={18} />
                </span>
                <h2 id="confirm-changes-title">Confirm Account Changes</h2>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                aria-label="Close dialog"
                onClick={closeConfirm}
                disabled={verifying}
              >
                <X size={18} />
              </button>
            </div>

            <p className="profile-modal-description">
              For your security, please enter your current password to authorize
              changes to your government account information.
            </p>

            <form onSubmit={handleConfirmSubmit}>
              <div className="profile-form-group">
                <label htmlFor="confirmCurrentPassword">Current Password</label>
                <div className="profile-input-wrapper">
                  <Lock size={16} className="profile-input-icon" />
                  <input
                    id="confirmCurrentPassword"
                    type={showCurrentPassword ? "text" : "password"}
                    value={currentPassword}
                    onChange={(event) => {
                      setCurrentPassword(event.target.value);
                      setConfirmError("");
                    }}
                    placeholder="Enter current password"
                    autoFocus
                    disabled={verifying}
                  />
                  <button
                    type="button"
                    className="profile-password-toggle"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? "Hide password" : "Show password"}
                  >
                    {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {confirmError && (
                <div className="profile-modal-error" role="alert">
                  <AlertCircle size={15} />
                  {confirmError}
                </div>
              )}

              <p className="profile-modal-notice">
                Password verification is required before saving. Your password is
                never stored in this browser.
              </p>

              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="profile-cancel-btn"
                  onClick={closeConfirm}
                  disabled={verifying}
                >
                  Cancel
                </button>
                <button type="submit" className="profile-save-btn" disabled={verifying}>
                  {verifying ? (
                    <>
                      <Loader2 size={16} className="profile-spin" />
                      Verifying…
                    </>
                  ) : (
                    <>
                      <Shield size={16} />
                      Confirm and Save
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}


      {/* ==========================================
          CHANGE PASSWORD MODAL
      ========================================== */}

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

                {/* CURRENT PASSWORD */}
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
                      aria-invalid={changePasswordErrors.current ? "true" : undefined}
                      aria-describedby={changePasswordErrors.current ? "changeCurrentError" : undefined}
                    />
                    <button
                      type="button"
                      className="profile-password-toggle"
                      onClick={() => toggleChangePasswordShow("current")}
                      aria-label={changePasswordShow.current ? "Hide current password" : "Show current password"}
                      aria-pressed={changePasswordShow.current}
                    >
                      {changePasswordShow.current ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {changePasswordErrors.current && (
                    <span id="changeCurrentError" className="profile-field-error">
                      {changePasswordErrors.current}
                    </span>
                  )}
                </div>

                {/* NEW PASSWORD */}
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
                      aria-invalid={changePasswordErrors.new ? "true" : undefined}
                      aria-describedby="changePasswordRequirements"
                    />
                    <button
                      type="button"
                      className="profile-password-toggle"
                      onClick={() => toggleChangePasswordShow("new")}
                      aria-label={changePasswordShow.new ? "Hide new password" : "Show new password"}
                      aria-pressed={changePasswordShow.new}
                    >
                      {changePasswordShow.new ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {changePasswordErrors.new && (
                    <span className="profile-field-error">{changePasswordErrors.new}</span>
                  )}

                  <div id="changePasswordRequirements" className="profile-password-strength">
                    <div className="profile-strength-header">
                      <span>Password Strength</span>
                      <span
                        className={`profile-strength-text${strength ? ` strength-${strength.toLowerCase()}` : ""}`}
                      >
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

                {/* CONFIRM NEW PASSWORD */}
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
                      aria-invalid={changePasswordErrors.confirm ? "true" : undefined}
                      aria-describedby={changePasswordErrors.confirm ? "changeConfirmError" : undefined}
                    />
                    <button
                      type="button"
                      className="profile-password-toggle"
                      onClick={() => toggleChangePasswordShow("confirm")}
                      aria-label={changePasswordShow.confirm ? "Hide confirmation password" : "Show confirmation password"}
                      aria-pressed={changePasswordShow.confirm}
                    >
                      {changePasswordShow.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {changePasswordErrors.confirm && (
                    <span id="changeConfirmError" className="profile-field-error">
                      {changePasswordErrors.confirm}
                    </span>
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
                Your password is sent only to the server to be verified and updated. It is
                never stored in this browser.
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
                <button
                  type="submit"
                  className="profile-save-btn security-btn"
                  disabled={changePasswordProcessing}
                >
                  {changePasswordProcessing ? (
                    <>
                      <Loader2 size={16} className="profile-spin" />
                      Updating…
                    </>
                  ) : (
                    <>
                      <Shield size={16} />
                      Update Password
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}


      {/* ==========================================
          CHANGE LOGIN EMAIL MODAL
      ========================================== */}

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
              Your login email is the address you sign in with. We will send a
              verification link to the new address before it replaces{" "}
              <strong>{account.email || "your current email"}</strong>.
            </p>

            <form onSubmit={handleChangeEmailSubmit} noValidate>
              <div className="profile-modal-body">

                {/* NEW EMAIL */}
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
                      aria-invalid={changeEmailErrors.newEmail ? "true" : undefined}
                      aria-describedby={changeEmailErrors.newEmail ? "changeNewEmailError" : undefined}
                    />
                  </div>
                  {changeEmailErrors.newEmail && (
                    <span id="changeNewEmailError" className="profile-field-error">
                      {changeEmailErrors.newEmail}
                    </span>
                  )}
                </div>

                {/* CONFIRM NEW EMAIL */}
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
                      aria-invalid={changeEmailErrors.confirm ? "true" : undefined}
                      aria-describedby={changeEmailErrors.confirm ? "changeConfirmEmailError" : undefined}
                    />
                  </div>
                  {changeEmailErrors.confirm && (
                    <span id="changeConfirmEmailError" className="profile-field-error">
                      {changeEmailErrors.confirm}
                    </span>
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
                Your login email does not change until the new address is verified
                and you confirm the change.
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
                <button
                  type="submit"
                  className="profile-save-btn security-btn"
                  disabled={changeEmailProcessing}
                >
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

    </div>
  );
}
