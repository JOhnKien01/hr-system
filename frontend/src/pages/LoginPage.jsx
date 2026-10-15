import {useNavigate} from "react-router-dom";
import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Eye, EyeOff, User, Lock } from "lucide-react";
import "../styles/pages/login.css";
import dotrLogo from "../assets/Dotr_logo.png";
import {Link} from "react-router-dom";
import { useAccount } from "../context/account";
import { setActor, recordSystemLog } from "../api/historyApi";

export default function EmployeeLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const { login } = useAccount();

  const handleLogin = async () => {
    if (submitting) return;
    const normalizedUsername = username.trim().toLowerCase();
    if (!normalizedUsername || !password) {
      setError("Enter your username and password to continue.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await login({ username: normalizedUsername, password });
      setActor(normalizedUsername);
      recordSystemLog("user logged in", `Signed in from this device.`);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message || "Sign in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleLogin();
  };

  return (
    <>
    <Helmet>
        <title>Login | DOTr Human Resource Information System</title>
        <meta
          name="description"
          content="Sign in to access the DOTr Human Resource Information System."
        />
    </Helmet>
    
    
    
    
    <div className="login-page">
      <div className="login-wrapper">
        {/* Card */}
        <div className="login-card">
          {/* Header */}
          <div className="login-header">
            <div className="login-icon-badge">
               <img src={dotrLogo} alt="DOTr Logo" className="login-logo" /> </div>
            <div className="login-title">DOTr- Human Resource Information System</div>
            <div className="login-subtitle">Sign in to access the Employee Information System</div>
          </div>

          {/* Error message */}
          {error && <div className="login-error">{error}</div>}

          {/* Username field */}
          <div className="login-field">
            <div className="login-input-group floating-input">
              <User size={16} className="login-input-icon" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder=" "
                className="login-input"
                required
                disabled={submitting}
              />

              <label className="floating-label">
                Username
              </label>
            </div>
          </div>

          {/* Password field */}
          <div className="login-field" style={{ marginBottom: "8px" }}>
            <div className="login-input-group floating-input">

                <Lock size={16} className="login-input-icon" />

                <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder=" "
                    className="login-input"
                    required
                />

                <label className="floating-label">
                  Password
                </label>

                 <div
                    className="login-toggle-icon"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </div>

            </div>
          </div>
          

          {/* Options row */}
          <div className="login-options-row">
            <div className="login-forgot"
            onClick={()  => navigate("/reset-password")}
            >
            Forgot Password?
            </div>
          </div>

          {/* Login button */}
          <div className="login-button" onClick={handleLogin} aria-disabled={submitting}>
              <p>{submitting ? "Signing In…" : "Sign In"}</p>
          </div>

          <div className="login-register-row">
              <span>Don't have an account?</span>

                  <button
                    type="button"
                    onClick={() => navigate("/register")}
                >
                      Register
                  </button>
          </div>
        </div>

        {/* Footer */}
        <p className="login-support">
            Having trouble signing in?{" "}
           <Link to="/contact-it-support">
              Contact IT support
            </Link>
        </p>
      </div>
    </div>
    </>
  );
}