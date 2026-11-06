import {useNavigate, useLocation, useSearchParams} from "react-router-dom";
import { useState, useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Eye, EyeOff, Mail, Lock } from "lucide-react";
import "../styles/pages/login.css";
import dotrLogo from "../assets/Dotr_logo.png";
import {Link} from "react-router-dom";
import { login, resendVerification, getMe } from "../api/authApi";
import { setActor } from "../api/historyApi";
import AccountStatusNotice from "../components/AccountStatusNotice";
import { validateRecoveryEmail } from "../utils/recoveryEmail";
import { TONE, registrationOutcome, resendOutcome } from "../utils/registrationStatus";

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
  const [forgotError, setForgotError] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const cooldownActive = cooldownSeconds > 0;

  // Remember me: keep the session cookie persistent (7 days) so a restart of
  // the browser or the machine doesn't ask for credentials again. The last
  // used choice is remembered on this device — one toggle, not a password.
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return localStorage.getItem("hris_remember_me") === "1";
    } catch {
      return false;
    }
  });

  const handleRememberMe = (checked) => {
    setRememberMe(checked);
    try {
      localStorage.setItem("hris_remember_me", checked ? "1" : "0");
    } catch {
      /* storage unavailable — the choice applies to this sign-in only */
    }
  };

  // Account status carried by the router: the registration / verification
  // outcome. This is a NEUTRAL, informational banner - never the red error
  // style, which is reserved for a failed sign-in.
  const [status, setStatus] = useState(location.state?.accountStatus || null);

  const navigate = useNavigate();

  // URL-driven banners are derived during render rather than flushed through
  // state-in-effect: ?backend=down (from ProtectedRoute when the session
  // check physically failed). The `error` state only carries messages from
  // the user's own actions (failed login attempt, etc.) and wins over the
  // URL texts.
  const backendDown = searchParams.get("backend") === "down";
  const pageError = backendDown
    ? "Can't reach the server. Check your connection and that the backend is running, then reload this page."
    : error;

  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // The URL code is also a signal that no session exists — clean the audit
  // actor (an external system) accordingly.
  useEffect(() => {
    if (backendDown) {
      setActor(null);
    }
  }, [backendDown]);

  const handleLogin = async () => {
    if (busy || cooldownActive) return;
    if (!email.trim() || !password.trim()) {
      setError("Enter your email address and password to continue.");
      return;
    }
    setError("");
    setPending("");
    setStatus(null);
    setBusy(true);
    try {
      await login({ email, password, rememberMe });

      // The session cookie IS the login state. If the API is reached from
      // another origin (the page is on a different host than the API), the
      // browser refuses to attach the SameSite=Lax cookie to the follow-up
      // calls, so /me answers 401 even though the password was correct.
      // Catch that here instead of bouncing the user back to this page.
      const account = await getMe();
      if (!account) {
        setError(
          "Signed in, but the browser did not keep the session. The app and the API must share one origin — set VITE_API_URL=/api so the session cookie is sent.",
        );
        return;
      }

      navigate("/dashboard");
    } catch (err) {
      if (err.code === "EMAIL_NOT_VERIFIED") {
        // The account exists but still needs its 6-digit code: an
        // informational status, not a failure.
        setPending(email.trim());
        setStatus({
          ...registrationOutcome({ emailSent: true, pending: true, email: email.trim() }),
          message: err.message,
        });
      } else {
        const seconds = err.status === 429 ? 15 * 60 : 5;
        const cooldown = Date.now() + seconds * 1000;
        setCooldownUntil(cooldown);
        setNow(Date.now());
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
      setError("");
      setStatus(resendOutcome(pending));
      // The PIN is typed on the confirmation screen, not here.
      navigate(`/verify?email=${encodeURIComponent(pending)}&sent=1`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleLogin();
  };

  // Password recovery is tied to the address the user is signing in with:
  // hand it to the reset screen instead of asking for it again there.
  const handleForgotPassword = () => {
    const result = validateRecoveryEmail(email);
    if (!result.ok) {
      setForgotError(result.message);
      return;
    }
    setForgotError("");
    navigate(`/reset-password?email=${encodeURIComponent(result.email)}`);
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

          {/* Account status: registration / verification outcome. Neutral or
              green - never the red error style, which is for a failed
              sign-in. */}
          {status && (
            <AccountStatusNotice
              tone={status.tone}
              title={status.title}
              message={status.message}
              email={status.email}
              onDismiss={() => setStatus(null)}
              actions={[
                ...(status.tone === TONE.success
                  ? [{ label: "Continue to Sign In", onClick: () => setStatus(null) }]
                  : [
                      ...(status.needsVerification
                        ? [
                            {
                              label: "Enter verification code",
                              onClick: () =>
                                navigate(
                                  `/verify?email=${encodeURIComponent(status.email || pending)}` +
                                    `&sent=${status.tone === TONE.warning ? "0" : "1"}`
                                ),
                            },
                          ]
                        : []),
                      ...(pending
                        ? [
                            {
                              label: busy ? "Sending..." : "Resend code",
                              onClick: handleResend,
                              disabled: busy,
                              variant: "secondary",
                            },
                          ]
                        : []),
                    ]),
              ]}
            />
          )}

          {/* Real authentication errors only */}
          {pageError && (
            <div className="login-error">
              {pageError}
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
            <label className="login-remember" htmlFor="login-remember-me">
              <input
                id="login-remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => handleRememberMe(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <div
              className="login-forgot"
              onClick={handleForgotPassword}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleForgotPassword(); }}
            >
            Forgot Password?
            </div>
          </div>

          {/* The recovery screen is tied to THIS email address - so the
              address has to be there (and valid) before we go there. */}
          {forgotError && (
            <div className="login-error">
              {forgotError}
            </div>
          )}

          {/* Login button */}
          <button
            type="button"
            className="login-button"
            onClick={handleLogin}
            disabled={busy || cooldownActive}
            aria-busy={busy}
            aria-disabled={busy || cooldownActive}
          >
            <p>
              {busy
                ? "Signing in..."
                : cooldownActive
                  ? `Please wait ${cooldownSeconds}s`
                  : "Sign In"}
            </p>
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
      </div>
    </div>
    </>
  );
}
