import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mail, ArrowLeft } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ResetPassword.css";
import dotrLogo from "../assets/Dotr_logo.png";

export default function ResetPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const navigate = useNavigate();

  const handleReset = () => {
    if (!email.trim()) {
      setError("Please enter your email address.");
      setMessage("");
      return;
    }

    setError("");

    // Temporary only
    console.log("Reset password request:", email);

    setMessage(
      "Password reset instructions have been sent in you email account."
    );
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleReset();
  };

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

          <div
            className="reset-button"
            onClick={handleReset}
          >
            <p>Send Reset Link</p>
          </div>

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