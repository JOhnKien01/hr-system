import { useState } from "react";
import {
  User,
  Mail,
  Phone,
  Building2,
  Briefcase,
  Shield,
  Lock,
  Eye,
  EyeOff,
  Save,
  Camera,
  CheckCircle,
  Pencil,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import { updateAccount } from "../api/accountApi";
import { useAccount } from "../context/account";
import "../styles/pages/ProfileSetting.css";

const EMPTY_PROFILE = {
  firstName: "",
  middleName: "",
  lastName: "",
  email: "",
  phone: "",
  position: "",
  office: "",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+\-\s()]{7,20}$/;

function validateProfile(profile) {
  const errors = {};
  if (!profile.firstName.trim()) errors.firstName = "First name is required.";
  if (!profile.lastName.trim()) errors.lastName = "Last name is required.";
  if (!profile.email.trim()) errors.email = "Email address is required.";
  else if (!EMAIL_PATTERN.test(profile.email.trim())) errors.email = "Enter a valid email address.";
  if (profile.phone.trim() && !PHONE_PATTERN.test(profile.phone.trim())) {
    errors.phone = "Enter a valid contact number.";
  }
  return errors;
}

function sameProfile(a, b) {
  return Object.keys(EMPTY_PROFILE).every((key) => (a[key] || "") === (b[key] || ""));
}

export default function ProfileSetting() {
  const { account: loadedAccount, loading: loadingAccount, error: loadError, reload } = useAccount();
  const account = loadedAccount || EMPTY_PROFILE;

  const [showPassword, setShowPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(EMPTY_PROFILE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveNotice, setSaveNotice] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  const [password, setPassword] = useState({
    current: "",
    newPassword: "",
    confirm: "",
  });

  const handleProfileChange = (event) => {
    const { name, value } = event.target;
    setDraft((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;
    setPassword((previous) => ({
      ...previous,
      [name]: value,
    }));
    setPasswordSaved(false);
  };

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

  const displayName =
    [account.firstName, account.middleName, account.lastName].filter(Boolean).join(" ") || "";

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

                  {/* EMAIL */}
                  <div className="profile-form-group">
                    <label htmlFor="email">Email Address</label>
                    <div className="profile-input-wrapper">
                      <Mail size={16} className="profile-input-icon" />
                      <input
                        id="email"
                        name="email"
                        type="email"
                        value={editing ? draft.email : account.email}
                        onChange={handleProfileChange}
                        readOnly={!editing}
                        tabIndex={editing ? undefined : -1}
                        aria-readonly={!editing}
                        placeholder=""
                      />
                    </div>
                    {fieldErrors.email && (
                      <span className="profile-field-error">{fieldErrors.email}</span>
                    )}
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

                  {/* OFFICE — full width */}
                  <div className="profile-form-group profile-form-full">
                    <label htmlFor="office">Office / Unit</label>
                    <div className="profile-input-wrapper">
                      <Building2 size={16} className="profile-input-icon" />
                      <input
                        id="office"
                        name="office"
                        type="text"
                        value={editing ? draft.office : account.office}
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
                <p>Change your password to keep your account secure.</p>
              </div>
            </div>

            <form
              className="profile-setting-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (password.newPassword !== password.confirm) {
                  window.alert("New password and confirm password do not match.");
                  return;
                }
                setPasswordSaved(true);
                setPassword({ current: "", newPassword: "", confirm: "" });
                setTimeout(() => setPasswordSaved(false), 3000);
              }}
            >
              {/* CURRENT PASSWORD */}
              <div className="profile-form-group">
                <label htmlFor="current">Current Password</label>
                <div className="profile-input-wrapper">
                  <Lock size={16} className="profile-input-icon" />
                  <input
                    id="current"
                    name="current"
                    type={showPassword ? "text" : "password"}
                    value={password.current}
                    onChange={handlePasswordChange}
                    placeholder="Enter current password"
                  />
                  <button
                    type="button"
                    className="profile-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="profile-form-grid">

                {/* NEW PASSWORD */}
                <div className="profile-form-group">
                  <label htmlFor="newPassword">New Password</label>
                  <div className="profile-input-wrapper">
                    <Lock size={16} className="profile-input-icon" />
                    <input
                      id="newPassword"
                      name="newPassword"
                      type={showPassword ? "text" : "password"}
                      value={password.newPassword}
                      onChange={handlePasswordChange}
                      placeholder="Enter new password"
                    />
                  </div>
                </div>

                {/* CONFIRM PASSWORD */}
                <div className="profile-form-group">
                  <label htmlFor="confirm">Confirm New Password</label>
                  <div className="profile-input-wrapper">
                    <Lock size={16} className="profile-input-icon" />
                    <input
                      id="confirm"
                      name="confirm"
                      type={showPassword ? "text" : "password"}
                      value={password.confirm}
                      onChange={handlePasswordChange}
                      placeholder="Confirm new password"
                    />
                  </div>
                </div>

              </div>

              <div className="profile-setting-card-footer">
                {passwordSaved && (
                  <span className="profile-save-success">
                    <CheckCircle size={15} />
                    Password updated
                  </span>
                )}
                <button type="submit" className="profile-save-btn security-btn">
                  <Lock size={16} />
                  Update Password
                </button>
              </div>
            </form>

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

    </div>
  );
}
