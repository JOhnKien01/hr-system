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
} from "lucide-react";

import "../styles/pages/ProfileSetting.css";

export default function ProfileSetting() {
  const [showPassword, setShowPassword] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [profile, setProfile] = useState({
    firstName: "John",
    middleName: "Kien",
    lastName: "Pilar",
    email: "john@example.com",
    phone: "09123456789",
    position: "System Administrator",
    office: "Information Technology",
  });

  const [password, setPassword] = useState({
    current: "",
    newPassword: "",
    confirm: "",
  });

  const handleProfileChange = (event) => {
    const { name, value } = event.target;
    setProfile((previous) => ({
      ...previous,
      [name]: value,
    }));
    setProfileSaved(false);
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;
    setPassword((previous) => ({
      ...previous,
      [name]: value,
    }));
    setPasswordSaved(false);
  };

  const handleProfileSubmit = (event) => {
    event.preventDefault();
    console.log("Profile information:", profile);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 3000);
  };

  const handlePasswordSubmit = (event) => {
    event.preventDefault();

    if (password.newPassword !== password.confirm) {
      alert("New password and confirm password do not match.");
      return;
    }

    console.log("Password information:", password);
    setPasswordSaved(true);
    setPassword({ current: "", newPassword: "", confirm: "" });
    setTimeout(() => setPasswordSaved(false), 3000);
  };

  const initials = `${profile.firstName[0]}${profile.lastName[0]}`;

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
            <span className="profile-summary-initials">{initials}</span>
            <button type="button" className="profile-summary-camera" aria-label="Change photo">
              <Camera size={14} />
            </button>
          </div>

          <h3 className="profile-summary-name">
            {profile.firstName} {profile.lastName}
          </h3>

          <p className="profile-summary-role">
            {profile.position}
          </p>

          <p className="profile-summary-office">
            {profile.office}
          </p>

          <div className="profile-summary-divider" />

          <div className="profile-summary-meta">
            <div className="profile-summary-meta-item">
              <Mail size={14} />
              <span>{profile.email}</span>
            </div>
            <div className="profile-summary-meta-item">
              <Phone size={14} />
              <span>{profile.phone}</span>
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
                <p>Update your personal and work details.</p>
              </div>
            </div>

            <form
              className="profile-setting-form"
              onSubmit={handleProfileSubmit}
            >
              <div className="profile-form-grid">

                {/* FIRST NAME */}
                <div className="profile-form-group">
                  <label htmlFor="firstName">First Name</label>
                  <div className="profile-input-wrapper">
                    <User size={16} className="profile-input-icon" />
                    <input
                      id="firstName"
                      name="firstName"
                      type="text"
                      value={profile.firstName}
                      onChange={handleProfileChange}
                      placeholder="Enter first name"
                    />
                  </div>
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
                      value={profile.middleName}
                      onChange={handleProfileChange}
                      placeholder="Enter middle name"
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
                      value={profile.lastName}
                      onChange={handleProfileChange}
                      placeholder="Enter last name"
                    />
                  </div>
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
                      value={profile.email}
                      onChange={handleProfileChange}
                      placeholder="Enter email address"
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
                      value={profile.phone}
                      onChange={handleProfileChange}
                      placeholder="Enter contact number"
                    />
                  </div>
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
                      value={profile.position}
                      onChange={handleProfileChange}
                      placeholder="Enter position"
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
                      value={profile.office}
                      onChange={handleProfileChange}
                      placeholder="Enter office or unit"
                    />
                  </div>
                </div>

              </div>

              <div className="profile-setting-card-footer">
                {profileSaved && (
                  <span className="profile-save-success">
                    <CheckCircle size={15} />
                    Changes saved
                  </span>
                )}
                <button type="submit" className="profile-save-btn">
                  <Save size={16} />
                  Save Changes
                </button>
              </div>
            </form>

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
              onSubmit={handlePasswordSubmit}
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

    </div>
  );
}
