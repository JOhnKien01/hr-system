import {useNavigate, useLocation, useSearchParams} from "react-router-dom";
import { useState, useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Eye, EyeOff, Mail, Lock } from "lucide-react";
import "../styles/pages/login.css";
import dotrLogo from "../assets/Dotr_logo.png";
import {Link} from "react-router-dom";
import { login, resendVerification } from "../api/authApi";
import { setActor } from "../api/historyApi";

export default function EmployeeLogin() {
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Prefilled only with the address handed over by the Register page (router
  // state, in memory). No credentials are ever stored or defaulted here.
  const [email, setEmail] = useState(location.state?.email?.trim() || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(""); // "email_unverified" banner state
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  const navigate = useNavigate();

  // The Google OAuth callback reports failures by redirecting back here with
  // ?error=<code> — show it in the same banner as everything else.
  useEffect(() => {
    const oauthError = searchParams.get("error");
    if (oauthError === "account_disabled") {
      setError("That account has been deactivated. Contact IT support.");
      setActor(null);
    } else if (oauthError) {
      setError("Google sign-in failed. Try again, or use your email and password.");
      setActor(null);
    }
  }, [searchParams]);

  const handleLogin = async () => {
    if (busy) return;
    if (!email.trim() || !password.trim()) {
      setError("Enter your email address and password to continue.");
      return;
    }
    setError("");
    setPending("");
    setBusy(true);
    try {
      await login({ email, password });
      navigate("/dashboard");
    } catch (err) {
      if (err.code === "EMAIL_NOT_VERIFIED") {
        setPending(email.trim());
        setError(err.message);
      } else if (err.code === "ACCOUNT_DISABLED") {
        setError(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (busy || !pending) return;
    setBusy(true);
    try {
      await resendVerification(pending);
      setResent(true);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleLogin();
  };

  // Google sign-in starts the server-side OAuth round-trip; the callback
  // redirects into the dashboard with the same session as email login.
  const handleGoogle = () => {
    setActor(null);
    const serverOrigin = (import.meta.env.VITE_API_URL?.trim() || "").replace(/\/api$/, "");
    if (!serverOrigin) {
      setError("API URL is not configured for Google sign-in.");
      return;
    }
    window.location.href = `${serverOrigin}/api/auth/google`;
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
          {error && (
            <div className="login-error">
              {error}
              {pending && !resent && (
                <button type="button" onClick={handleResend} style={{ marginLeft: "8px" }}>
                  Resend verification email
                </button>
              )}
            </div>
          )}

          {resent && (
            <div className="login-error" style={{ color: "#155724" }}>
              If that address needs verification, a new email has been sent.
            </div>
          )}

          {!password && location.state?.email && (
            <div className="login-error" style={{ color: "#155724" }}>
              Account created — finish by signing in below.
            </div>
          )}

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
              <p>{busy ? "Signing in..." : "Sign In"}</p>
          </div>

          {/* Divider + Google sign-in */}
          <p style={{ textAlign: "center", margin: "10px 0", fontSize: "12px", opacity: 0.6 }}>— or —</p>
          <button
            type="button"
            onClick={handleGoogle}
            style={{
              width: "100%",
              padding: "10px 16px",
              border: "1px solid #ccc",
              borderRadius: "8px",
              background: "#fff",
              cursor: "pointer",
              fontWeight: 500,
            }}
          >
            Sign in with Google
          </button>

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
