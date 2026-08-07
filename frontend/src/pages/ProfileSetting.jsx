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
} from "lucide-react";

import "../styles/pages/ProfileSetting.css";

export default function ProfileSetting() {
  const [showPassword, setShowPassword] = useState(false);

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
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;

    setPassword((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleProfileSubmit = (event) => {
    event.preventDefault();

    /*
      FRONTEND ONLY FOR NOW.

      API connection can be added later.
    */

    console.log("Profile information:", profile);

    alert("Profile information saved.");
  };

  const handlePasswordSubmit = (event) => {
    event.preventDefault();

    /*
      FRONTEND ONLY FOR NOW.
    */

    if (password.newPassword !== password.confirm) {
      alert("New password and confirm password do not match.");
      return;
    }

    console.log("Password information:", password);

    alert("Password updated.");

    setPassword({
      current: "",
      newPassword: "",
      confirm: "",
    });
  };

  return (
    <div className="profile-setting-page">

      {/* ==========================================
          PAGE HEADER
      ========================================== */}

      <div className="profile-setting-header">

        <div>
          <h1>Profile Settings</h1>

          <p>
            Manage your personal information and account settings.
          </p>
        </div>

      </div>


      {/* ==========================================
          PROFILE INFORMATION
      ========================================== */}

      <div className="profile-setting-card">

        <div className="profile-setting-card-header">

          <div className="profile-setting-section-icon">
            <User size={20} />
          </div>

          <div>
            <h2>Profile Information</h2>

            <p>
              Update your personal and work information.
            </p>
          </div>

        </div>


        <form
          className="profile-setting-form"
          onSubmit={handleProfileSubmit}
        >

          <div className="profile-form-grid">

            {/* FIRST NAME */}

            <div className="profile-form-group">

              <label htmlFor="firstName">
                First Name
              </label>

              <div className="profile-input-wrapper">

                <User size={17} />

                <input
                  id="firstName"
                  name="firstName"
                  type="text"
                  value={profile.firstName}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* MIDDLE NAME */}

            <div className="profile-form-group">

              <label htmlFor="middleName">
                Middle Name
              </label>

              <div className="profile-input-wrapper">

                <User size={17} />

                <input
                  id="middleName"
                  name="middleName"
                  type="text"
                  value={profile.middleName}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* LAST NAME */}

            <div className="profile-form-group">

              <label htmlFor="lastName">
                Last Name
              </label>

              <div className="profile-input-wrapper">

                <User size={17} />

                <input
                  id="lastName"
                  name="lastName"
                  type="text"
                  value={profile.lastName}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* EMAIL */}

            <div className="profile-form-group">

              <label htmlFor="email">
                Email Address
              </label>

              <div className="profile-input-wrapper">

                <Mail size={17} />

                <input
                  id="email"
                  name="email"
                  type="email"
                  value={profile.email}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* PHONE */}

            <div className="profile-form-group">

              <label htmlFor="phone">
                Contact Number
              </label>

              <div className="profile-input-wrapper">

                <Phone size={17} />

                <input
                  id="phone"
                  name="phone"
                  type="text"
                  value={profile.phone}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* POSITION */}

            <div className="profile-form-group">

              <label htmlFor="position">
                Position
              </label>

              <div className="profile-input-wrapper">

                <Briefcase size={17} />

                <input
                  id="position"
                  name="position"
                  type="text"
                  value={profile.position}
                  onChange={handleProfileChange}
                />

              </div>

            </div>


            {/* OFFICE */}

            <div className="profile-form-group">

              <label htmlFor="office">
                Office / Unit
              </label>

              <div className="profile-input-wrapper">

                <Building2 size={17} />

                <input
                  id="office"
                  name="office"
                  type="text"
                  value={profile.office}
                  onChange={handleProfileChange}
                />

              </div>

            </div>

          </div>


          <div className="profile-setting-card-footer">

            <button
              type="submit"
              className="profile-save-btn"
            >
              <Save size={17} />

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

          <div className="profile-setting-section-icon">
            <Shield size={20} />
          </div>

          <div>
            <h2>Account Security</h2>

            <p>
              Change your password to keep your account secure.
            </p>
          </div>

        </div>


        <form
          className="profile-setting-form"
          onSubmit={handlePasswordSubmit}
        >

          {/* CURRENT PASSWORD */}

          <div className="profile-form-group">

            <label htmlFor="current">
              Current Password
            </label>

            <div className="profile-input-wrapper">

              <Lock size={17} />

              <input
                id="current"
                name="current"
                type={showPassword ? "text" : "password"}
                value={password.current}
                onChange={handlePasswordChange}
              />

              <button
                type="button"
                className="profile-password-toggle"
                onClick={() =>
                  setShowPassword((previous) => !previous)
                }
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
              >
                {showPassword ? (
                  <EyeOff size={17} />
                ) : (
                  <Eye size={17} />
                )}
              </button>

            </div>

          </div>


          {/* NEW PASSWORD */}

          <div className="profile-form-grid">

            <div className="profile-form-group">

              <label htmlFor="newPassword">
                New Password
              </label>

              <div className="profile-input-wrapper">

                <Lock size={17} />

                <input
                  id="newPassword"
                  name="newPassword"
                  type={showPassword ? "text" : "password"}
                  value={password.newPassword}
                  onChange={handlePasswordChange}
                />

              </div>

            </div>


            {/* CONFIRM PASSWORD */}

            <div className="profile-form-group">

              <label htmlFor="confirm">
                Confirm New Password
              </label>

              <div className="profile-input-wrapper">

                <Lock size={17} />

                <input
                  id="confirm"
                  name="confirm"
                  type={showPassword ? "text" : "password"}
                  value={password.confirm}
                  onChange={handlePasswordChange}
                />

              </div>

            </div>

          </div>


          <div className="profile-setting-card-footer">

            <button
              type="submit"
              className="profile-save-btn"
            >
              <Lock size={17} />

              Update Password
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}