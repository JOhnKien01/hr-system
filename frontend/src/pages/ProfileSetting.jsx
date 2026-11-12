import { useState } from "react";
import {
  User,
  Mail,
  Briefcase,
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
  Shield,
} from "lucide-react";

import dotrLogo from "../assets/Dotr_logo.png";
import { updateAccount } from "../api/accountApi";
import { useAccount, displayNameOf } from "../context/account";
import ConfirmDialog from "../components/ConfirmDialog";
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

function validateProfile(profile) {
  const errors = {};
  if (!profile.firstName.trim()) errors.firstName = "First name is required.";
  if (!profile.lastName.trim()) errors.lastName = "Last name is required.";
  return errors;
}

function sameProfile(a, b) {
  return Object.keys(EMPTY_PROFILE).every((key) => (a[key] || "") === (b[key] || ""));
}

export default function ProfileSetting() {
  const { account: loadedAccount, loading: loadingAccount, error: loadError, reload } = useAccount();
  const account = loadedAccount || EMPTY_PROFILE;

  const [failedAvatarSrc, setFailedAvatarSrc] = useState("");
  const summaryAvatarSrc =
    account.picture && account.picture !== failedAvatarSrc
      ? account.picture
      : dotrLogo;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(EMPTY_PROFILE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveNotice, setSaveNotice] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  const handleProfileChange = (event) => {
    const { name, value } = event.target;
    setDraft((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
  };

  const startEditing = () => {
    setDraft(account);
    setFieldErrors({});
    setSaveNotice(false);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (!sameProfile(draft, account)) {
      // The app never uses a native confirm(): the shared ConfirmDialog keeps
      // the look and the keyboard/overlay behaviour consistent.
      setShowDiscardConfirm(true);
      return;
    }
    setDraft(account);
    setFieldErrors({});
    setEditing(false);
  };

  const discardChanges = () => {
    setShowDiscardConfirm(false);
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

  const displayName = displayNameOf(account);

  return (
    <div className="profile-setting-page">

      <div className="profile-setting-header">
        <div>
          <h1>Account Settings</h1>
          <p>Manage your personal information.</p>
        </div>
        {editing && (
          <span className="profile-editing-badge">
            <Pencil size={13} />
            Editing
          </span>
        )}
      </div>


      <div className="profile-setting-layout">


        <div className="profile-summary-card">

          <div className="profile-summary-avatar">
            <img
              src={summaryAvatarSrc}
              alt="Account profile"
              className="profile-summary-logo"
              onError={() => setFailedAvatarSrc(account.picture || "")}
            />
            <button type="button" className="profile-summary-camera" aria-label="Change photo">
              <Camera size={14} />
            </button>
          </div>

          <h3 className="profile-summary-name">
            {displayName}
          </h3>

          <p className="profile-summary-role">
            {(editing ? draft.position : account.position) || ""}
          </p>

          <div className="profile-summary-divider" />

          <div className="profile-summary-meta">
            <div className="profile-summary-meta-item">
              <Mail size={14} />
              <span>{account.email || ""}</span>
            </div>
          </div>

        </div>


        <div className="profile-setting-panels">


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
                        title="This is the email address you signed in with. Change it in Settings → Security."
                        placeholder=""
                      />
                    </div>
                  </div>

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


        </div>

      </div>


      <ConfirmDialog
        open={showDiscardConfirm}
        title="Discard unsaved changes?"
        message="Your edits to your account information will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger
        onConfirm={discardChanges}
        onCancel={() => setShowDiscardConfirm(false)}
      />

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
