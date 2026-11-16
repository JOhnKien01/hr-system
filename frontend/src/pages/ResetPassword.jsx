import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Mail, ArrowLeft, Lock, Eye, EyeOff, Check, Circle } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ResetPassword.css";
import dotrLogo from "../assets/Dotr_logo.png";

import { forgotPassword, resetPassword } from "../api/authApi";
import { createSubmitLock } from "../utils/submitLock";
import {
  PASSWORD_REQUIREMENTS_MESSAGE,
  PASSWORD_RULES,
  isPasswordValid,
  passwordRequirements,
  passwordStrength,
  passwordStrengthPercent,
} from "../utils/passwordRules";

// ── Page modes ──────────────────────────────────────────────────────────────
//   ?token=<64 hex chars>            → SET NEW PASSWORD (email link landed here)
//   ?email=<address>                 → REQUEST A RESET LINK for THAT address
//   neither                          → ask the visitor to start from sign-in
//
// The recovery address is handed over by the sign-in page and is shown
// read-only: a reset link is only ever sent to the address on the account, so
// there is nothing to choose here (and no way to redirect someone else's
// reset mail).

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();
  const emailFromUrl = (searchParams.get("email") || "").trim().toLowerCase();

  useEffect(() => {
    if (typeof window !== "undefined" && window.desktopAPI?.appReady) {
      try { window.desktopAPI.appReady(); } catch {}
    }
  }, []);

  const [email] = useState(emailFromUrl);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const submitLock = useRef(createSubmitLock()).current;

  // Same password policy and live feedback the Register page uses
  // (utils/passwordRules.js), so both screens accept exactly the same
  // passwords and the server's rules are visible while typing.
  const passwordChecks = passwordRequirements(password);
  const strength = passwordStrength(password);
  const strengthPercent = passwordStrengthPercent(password);

  const navigate = useNavigate();

  const handleRequest = async () => {
    if (!submitLock.start()) return;
    if (!email) {
      submitLock.finish();
      setError("No email address to send the reset link to.");
      return;
    }
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const data = await forgotPassword(email);
      setMessage(data.message || "Password reset instructions have been sent to your email account.");
    } catch (err) {
      setError(err.message || "Could not request the reset email. Please try again.");
    } finally {
      submitLock.finish();
      setBusy(false);
    }
  };

  const handleSetNewPassword = async () => {
    if (busy) return;
    setError("");
    if (!isPasswordValid(password)) {
      setError(PASSWORD_REQUIREMENTS_MESSAGE);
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
                    className="reset-input reset-input-has-toggle"
                    placeholder=" "
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <label className="floating-label">New password</label>
                  <button
                    type="button"
                    className="reset-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {password.length > 0 && (
                  <div className="reset-password-strength">
                    <div className="reset-strength-header">
                      <span>Password Strength</span>
                      <span className={`reset-strength-text ${strength ? `strength-${strength.toLowerCase()}` : ""}`}>
                        {strength}
                      </span>
                    </div>

                    <div className="reset-strength-bar">
                      <div
                        className={`reset-strength-progress ${strength ? `progress-${strength.toLowerCase()}` : ""}`}
                        style={{ width: `${strengthPercent}%` }}
                      />
                    </div>

                    <div className="reset-password-requirements">
                      {PASSWORD_RULES.map((rule) => (
                        <div
                          key={rule.key}
                          className={`reset-password-requirement ${passwordChecks[rule.key] ? "requirement-valid" : ""}`}
                        >
                          {passwordChecks[rule.key] ? <Check size={14} /> : <Circle size={14} />}
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="reset-input-group floating-input" style={{ marginTop: "14px" }}>
                  <Lock size={16} className="reset-input-icon" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    className="reset-input reset-input-has-toggle"
                    placeholder=" "
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <label className="floating-label">Confirm new password</label>
                  <button
                    type="button"
                    className="reset-password-toggle"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    aria-pressed={showConfirmPassword}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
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
              {email
                ? "We'll send password reset instructions to the address you're signing in with."
                : "Enter your email address on the sign-in page, then choose Forgot Password?."}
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

          {/* The recovery address is fixed: it came from the sign-in page and
              a reset link is only ever sent to the address on the account. */}
          {email && !message && (
            <div className="reset-field">
              <div className="reset-input-group floating-input">

                <Mail size={16} className="reset-input-icon" />

                <input
                  type="email"
                  className="reset-input"
                  value={email}
                  readOnly
                  aria-readonly="true"
                  tabIndex={-1}
                />

                <label className="floating-label">
                  Recovery email
                </label>

              </div>
            </div>
          )}

          {!email && (
            <div className="reset-error" style={{ marginTop: "18px" }}>
              No email address to send the reset link to. Go back to sign in, enter your email address, then choose “Forgot Password?”.
            </div>
          )}

          {email && !message && (
            <div
              className="reset-button"
              onClick={handleRequest}
              role="button"
              tabIndex={0}
              aria-busy={busy}
              onKeyDown={(e) => { if (e.key === "Enter") handleRequest(); }}
              style={{ opacity: busy ? 0.7 : 1, cursor: busy ? "wait" : "pointer" }}
            >
              <p>
                {busy && <span className="spinner" aria-hidden="true" />}
                {busy ? "Sending..." : "Send Reset Link"}
              </p>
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
