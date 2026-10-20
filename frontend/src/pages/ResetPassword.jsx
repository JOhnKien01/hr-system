import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Mail, ArrowLeft, Lock } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ResetPassword.css";
import dotrLogo from "../assets/Dotr_logo.png";

import { forgotPassword, resetPassword } from "../api/authApi";

// ── Page modes ──────────────────────────────────────────────────────────────
//   ?token=<64 hex chars> → SET NEW PASSWORD (email link landed here)
//   no token              → REQUEST A RESET LINK (email address form)

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const navigate = useNavigate();

  const handleRequest = async () => {
    if (busy) return;
    if (!email.trim()) {
      setError("Please enter your email address.");
      setMessage("");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const data = await forgotPassword(email);
      setMessage(data.message || "Password reset instructions have been sent to your email account.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSetNewPassword = async () => {
    if (busy) return;
    setError("");
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[@#$%^&*!]/.test(password)) {
      setError("Password needs at least 8 characters with an uppercase letter, lowercase letter, number, and special character (@#$%^&*!).");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const data = await resetPassword({ token, password, confirmPassword });
      setDone(true);
      setMessage(data.message || "Password updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key !== "Enter") return;
    if (token) handleSetNewPassword();
    else handleRequest();
  };

  // ── SET NEW PASSWORD MODE ────────────────────────────────────────────────
  if (token) {
    return (
      <>
      <Helmet>
        <title>Set New Password | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="reset-page">
        <div className="reset-wrapper">
          <div className="reset-card">
            <div className="reset-header">
              <div className="reset-icon-badge">
                <img src={dotrLogo} alt="DOTr Logo" className="reset-logo" />
              </div>
              <div className="reset-title">Set New Password</div>
              <div className="reset-subtitle">
                Choose a new password for your DOTr HRIS account.
              </div>
            </div>

            {error && <div className="reset-error">{error}</div>}
            {message && (
              <div className="reset-success">
                {message}
                <div style={{ textAlign: "center", marginTop: "10px" }}>
                  <button
                    type="button"
                    onClick={() => navigate("/", { state: {} })}
                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline", font: "inherit" }}
                  >
                    Go to sign in
                  </button>
                </div>
              </div>
            )}

            {!done && (
              <div className="reset-field">
                <div className="reset-input-group floating-input">
                  <Lock size={16} className="reset-input-icon" />
                  <input
                    type={showPassword ? "text" : "password"}
                    className="reset-input"
                    placeholder=" "
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <label className="floating-label">New password</label>
                </div>
                <div className="reset-input-group floating-input" style={{ marginTop: "14px" }}>
                  <Lock size={16} className="reset-input-icon" />
                  <input
                    type={showPassword ? "text" : "password"}
                    className="reset-input"
                    placeholder=" "
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <label className="floating-label">Confirm new password</label>
                </div>
              </div>
            )}

            {!done && (
              <div className="reset-button" onClick={handleSetNewPassword}>
                <p>{busy ? "Saving..." : "Update Password"}</p>
              </div>
            )}

            <div className="back-login" onClick={() => navigate("/")}>
              <ArrowLeft size={16} />
              Back to Sign In
            </div>
          </div>
        </div>
      </div>
      </>
    );
  }

  // ── REQUEST RESET MODE ───────────────────────────────────────────────────
  return (
    <>
    <Helmet>
      <title>Reset Password | DOTr Human Resource Information System</title>
        </Helmet>

    <div className="reset-page">
      <div className="reset-wrapper">

        <div className="reset-card">

          <div className="reset-header">
            <div className="reset-icon-badge">
              <img src={dotrLogo} alt="DOTr Logo" className="reset-logo" />
            </div>

            <div className="reset-title">
              Reset Password
            </div>

            <div className="reset-subtitle">
              Enter your registered email address to receive password reset instructions.
            </div>
          </div>

          {error && (
            <div className="reset-error">
              {error}
            </div>
          )}

          {message && (
            <div className="reset-success">
              {message}
            </div>
          )}

          {!message && (
            <div className="reset-field">
              <div className="reset-input-group floating-input">

                <Mail size={16} className="reset-input-icon" />

                <input
                  type="email"
                  className="reset-input"
                  placeholder=" "
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={handleKeyDown}
                />

                <label className="floating-label">
                  Email address
                </label>

              </div>
            </div>
          )}

          {!message && (
            <div className="reset-button" onClick={handleRequest}>
              <p>{busy ? "Sending..." : "Send Reset Link"}</p>
            </div>
          )}

          <div
            className="back-login"
            onClick={() => navigate("/")}
          >
            <ArrowLeft size={16} />
            Back to Sign In
          </div>

        </div>

        <div className="reset-footer">
          Need assistance?{" "}
          <span className="reset-footer-link">
            Contact IT support
          </span>
        </div>

      </div>
    </div>
    </>
  );
}
