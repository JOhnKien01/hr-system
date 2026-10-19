import {useNavigate, useLocation} from "react-router-dom";
import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Eye, EyeOff, Mail, Lock } from "lucide-react";
import "../styles/pages/login.css";
import dotrLogo from "../assets/Dotr_logo.png";
import {Link} from "react-router-dom";
import { setActor, recordSystemLog } from "../api/historyApi";

export default function EmployeeLogin() {
  const location = useLocation();

  // Prefilled with the address just registered (handed over in router state by
  // Register). Whatever is signed in here becomes the account's login email.
  const [email, setEmail] = useState(location.state?.email || "admin@gmail.com");
  const [password, setPassword] = useState("admin123");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const navigate = useNavigate();

  const handleLogin = () => {
    if (!email.trim() || !password.trim()) {
      setError("Enter your email address and password to continue.");
      return;
    }    setError("");
    // Temporary only 

    localStorage.setItem("token", "sample_token");

   console.log("Logging in:", { email, password });

    // Audit trail: remember who is signed in and record the login event so it
    // shows up on the History page. Fire-and-forget — never blocks navigation.
    setActor(email.trim());
    recordSystemLog("user logged in", `Signed in from this device.`);

    navigate("/dashboard");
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

          {/* Email field */}
          <div className="login-field">
            <div className="login-input-group floating-input">
              <Mail size={16} className="login-input-icon" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder=" "
                className="login-input"
                required
              />

              <label className="floating-label">
                Email address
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
          <div className="login-button" onClick={handleLogin}>
              <p>Sign In</p>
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