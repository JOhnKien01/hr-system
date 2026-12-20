import {useNavigate, useLocation, useSearchParams} from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import { Helmet } from "react-helmet-async";
import { AlertCircle, Eye, EyeOff, Mail, Lock } from "lucide-react";
import "../styles/pages/login.css";
import dotrLogo from "../assets/Dotr_logo.png";
import { login, resendVerification, getMe, getGoogleAuthStatus, startGoogleAuth } from "../api/authApi";
import { setActor } from "../api/historyApi";
import AccountStatusNotice from "../components/account/AccountStatusNotice";
import { EMAIL_PATTERN, validateRecoveryEmail } from "../utils/recoveryEmail";
import { TONE, registrationOutcome, resendOutcome } from "../utils/registrationStatus";
import { showError } from "../utils/toast";
import { friendlyGoogleAuthError } from "../utils/googleAuthError";

export default function EmployeeLogin() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Prefilled only with the address handed over by the Register page (router
  // state, in memory). No credentials are ever stored or defaulted here.
  const RECENT_ACCOUNTS_KEY = "hris_recent_accounts";
  const RECENT_ACCOUNTS_MAX = 5;
  function loadRecentAccounts() {
    try {
      const raw = localStorage.getItem(RECENT_ACCOUNTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  function persistRecentAccounts(list) {
    try {
      localStorage.setItem(RECENT_ACCOUNTS_KEY, JSON.stringify(list));
    } catch {
      /* storage unavailable */
    }
  }
  const [recentAccounts, setRecentAccounts] = useState(loadRecentAccounts);
  const [view, setView] = useState(() => (loadRecentAccounts().length > 0 ? "recent" : "email"));
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [email, setEmail] = useState(location.state?.email?.trim() || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // One error slot per field. The password error is an object (not a string)
  // so a repeat attempt with the same message still re-runs the shake timer.
  const [emailError, setEmailError] = useState("");
  const [passwordFailure, setPasswordFailure] = useState(null);
  const [passwordShaking, setPasswordShaking] = useState(false);
  const loginInFlight = useRef(false);
  const passwordInputRef = useRef(null);
  const [pending, setPending] = useState(""); // "email_unverified" banner state
  const [busy, setBusy] = useState(false);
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

  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleChecked, setGoogleChecked] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // If the user navigates away to Google and then comes back via the browser
  // Back button, the page can be restored from the bfcache with googleBusy
  // still true, leaving the "Continuing with Google..." button stuck and
  // disabled. Reset it whenever the page becomes visible again.
  useEffect(() => {
    const resetGoogleBusy = () => setGoogleBusy(false);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") resetGoogleBusy();
    };
    window.addEventListener("pageshow", resetGoogleBusy);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pageshow", resetGoogleBusy);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);
  const [googleStatus, setGoogleStatus] = useState(null);

  const googleUnavailable = googleChecked && !googleEnabled;

  // Account status carried by the router: the registration / verification
  // outcome. This is a NEUTRAL, informational banner - never the red error
  // style, which is reserved for a failed sign-in.
  const [status, setStatus] = useState(location.state?.accountStatus || null);

  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    let retry;
    // A failed check means the API is unreachable (e.g. it is restarting), not
    // that Google is unconfigured — retry instead of showing a false banner.
    const check = () => {
      getGoogleAuthStatus()
        .then((res) => {
          if (!active) return;
          setGoogleEnabled(Boolean(res?.enabled));
          setGoogleChecked(true);
        })
        .catch(() => {
          if (active) retry = window.setTimeout(check, 2000);
        });
    };
    check();
    return () => {
      active = false;
      window.clearTimeout(retry);
    };
  }, []);

  useEffect(() => {
    const code = searchParams.get("google");
    if (!code) return;
    const messages = {
      cancelled: { tone: TONE.pending, title: "Google sign-in canceled", message: "You canceled Google sign-in. You can try again or sign in with your email and password." },
      account_exists: { tone: TONE.warning, title: "Account already exists", message: "An account with this email address already exists. Sign in with your password, then link Google from Account Settings." },
      google_account_conflict: { tone: TONE.warning, title: "Google account not linked", message: "This email already has a different Google account linked. Sign in with your password and manage the linked Google account in Account Settings." },
      account_disabled: { tone: TONE.error, title: "Account unavailable", message: "This account has been deactivated. Contact an administrator." },
      pending_approval: { tone: TONE.pending, title: "Account pending approval", message: "Your email is verified. An administrator must approve this account before you can sign in." },
      email_unverified: { tone: TONE.error, title: "Google email not verified", message: "Your Google account email must be verified before it can be used to sign in or create an account." },
      already_linked: { tone: TONE.error, title: "Google account already linked", message: "That Google account is already linked to another application account." },
      already_logged_in: { tone: TONE.warning, title: "Already signed in elsewhere", message: "This account is currently signed in on another device. Sign out there first, then sign in here." },
      not_configured: { tone: TONE.error, title: "Google sign-in unavailable", message: "Google sign-in is not configured on the server yet. Sign in with your email and password instead, or set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URIS in backend/.env.local and restart the backend." },
      invalid_state: { tone: TONE.error, title: "Google sign-in failed", message: "The sign-in request was invalid or expired. Please try again." },
      invalid_redirect: { tone: TONE.error, title: "Google sign-in failed", message: "The Google sign-in callback is not allowed by the server configuration." },
      invalid_token: { tone: TONE.error, title: "Google sign-in failed", message: "Google authentication could not be verified. Please try again." },
      signin_required: { tone: TONE.warning, title: "Sign in required", message: "Sign in to your account before linking Google." },
      failed: { tone: TONE.error, title: "Google sign-in failed", message: "Google sign-in could not be completed. Please try again." },
      start_failed: { tone: TONE.error, title: "Google sign-in failed", message: "Could not start Google sign-in. Please try again." },
      missing_code: { tone: TONE.error, title: "Google sign-in failed", message: "Google did not return a valid authorization result. Please try again." },
    };
    // The code travels with the banner: `already_logged_in` is the only case
    // that offers the takeover action.
    setGoogleStatus({ ...(messages[code] || messages.failed), code });
    // Consume the one-time callback code from the URL so a refresh (or a
    // later visit) does not re-show the same "try again" banner.
    const next = new URLSearchParams(searchParams);
    next.delete("google");
    setSearchParams(next, { replace: true });
  }, [searchParams]);

  // URL-driven notice: ?backend=down (from ProtectedRoute when the session
  // check physically failed). Every other failure uses a field error, a toast
  // or a dedicated account alert — never a second banner here.
  const backendDown = searchParams.get("backend") === "down";

  useEffect(() => {
    if (recentAccounts.length === 0 && view !== "email") {
      setView("email");
      setSelectedAccount(null);
    }
  }, [recentAccounts, view]);

  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // The shake is deliberately short-lived; editing the password clears both
  // the error and this timer, so no stale styling can reappear.
  useEffect(() => {
    if (!passwordFailure) return undefined;
    const shakeTimer = window.setTimeout(() => setPasswordShaking(false), 400);
    return () => window.clearTimeout(shakeTimer);
  }, [passwordFailure]);

  // The URL code is also a signal that no session exists — clean the audit
  // actor (an external system) accordingly.
  useEffect(() => {
    if (backendDown) {
      setActor(null);
    }
  }, [backendDown]);

  // `takeOver` is only set by the ALREADY_LOGGED_IN recovery action: the same
  // credentials are re-sent with permission to revoke the other device's
  // session. The server ignores it otherwise.
  const submitLogin = async ({ takeOver = false } = {}) => {
    // Ref closes the gap before React commits `busy` (Enter can fire twice).
    if (loginInFlight.current || busy || cooldownActive) return;

    // Field-specific validation: one message on the field that is wrong.
    const address = email.trim();
    let valid = true;
    if (!address) {
      setEmailError("Enter your email address.");
      valid = false;
    } else if (!EMAIL_PATTERN.test(address)) {
      setEmailError("Enter a valid email address.");
      valid = false;
    }
    if (!password.trim()) {
      setPasswordFailure({ message: "Enter your password." });
      valid = false;
    }
    if (!valid) return;

    setEmailError("");
    setPasswordFailure(null);
    setPasswordShaking(false);
    setPending("");
    setStatus(null);
    loginInFlight.current = true;
    setBusy(true);
    try {
      await login({ email, password, rememberMe, takeOver });

      // The session cookie IS the login state. If the API is reached from
      // another origin (the page is on a different host than the API), the
      // browser refuses to attach the SameSite=Lax cookie to the follow-up
      // calls, so /me answers 401 even though the password was correct.
      // Catch that here instead of bouncing the user back to this page.
      const account = await getMe();
      if (!account) {
        showError(
          "Signed in, but the browser did not keep the session. The app and the API must share one origin — set VITE_API_URL=/api so the session cookie is sent.",
          { key: "login" },
        );
        return;
      }

      // Remember this account for the "recently used" picker on the login page.
      const entry = {
        email: account.email || address,
        name: account.name || account.firstName || null,
        picture: account.picture || account.customPictureUrl || account.googlePictureUrl || null,
      };
      setRecentAccounts((prev) => {
        const filtered = prev.filter(
          (a) => String(a?.email || "").toLowerCase() !== String(entry.email).toLowerCase()
        );
        const next = [entry, ...filtered].slice(0, RECENT_ACCOUNTS_MAX);
        persistRecentAccounts(next);
        return next;
      });

      // Every account, admins included, starts on the Dashboard. An admin used
      // to be sent to /admin here, which is also where a new session landed
      // after the application-lock passcode was entered — so the first screen
      // of a fresh admin login was the user-management page instead of the
      // Dashboard. The Administrator page stays one sidebar click away.
      navigate("/dashboard");
    } catch (err) {
      if (err.code === "EMAIL_NOT_VERIFIED") {
        // The account exists but still needs its 6-digit code: an
        // informational status, not a failure.
        setPending(address);
        setStatus({
          ...registrationOutcome({ emailSent: true, pending: true, email: address }),
          message: err.message,
        });
      } else if (err.code === "PENDING_APPROVAL") {
        // Email verified but an administrator has not approved the account yet.
        setStatus({
          tone: TONE.pending,
          title: "Account pending approval",
          message: err.message,
        });
        setCooldownUntil(Date.now() + 5 * 1000);
        setNow(Date.now());
      } else if (err.status === 403 || err.code === "ACCOUNT_DISABLED") {
        // Account restrictions get one dedicated explanatory alert.
        setStatus({ tone: TONE.error, title: "Account unavailable", message: err.message });
        setCooldownUntil(Date.now() + 5 * 1000);
        setNow(Date.now());
      } else if (err.status === 409 && err.code === 'ALREADY_LOGGED_IN') {
        // The other device may simply be gone (crash, force shutdown). Offer to
        // revoke that session with the password just entered.
        setStatus({
          tone: TONE.warning,
          title: 'Already signed in elsewhere',
          message: err.message,
          sessionConflict: true,
        });
        setCooldownUntil(0);
      } else if (err.status === 401) {
        // Wrong credentials: one animated field error, no popup or toast.
        setPasswordFailure({ message: err.message });
        setPasswordShaking(true);
        const cooldown = Date.now() + 5 * 1000;
        setCooldownUntil(cooldown);
        setNow(Date.now());
      } else {
        // Network / server failures use the app's single toast channel.
        const seconds = err.status === 429 ? 15 * 60 : 5;
        setCooldownUntil(Date.now() + seconds * 1000);
        setNow(Date.now());
        showError(err.message, { key: "login" });
      }
    } finally {
      loginInFlight.current = false;
      setBusy(false);
    }
  };

  // The buttons/Enter handler pass nothing; the recovery action passes the
  // flag explicitly.
  const handleLogin = () => submitLogin();

  // One entry point for the Google button and its recovery action: taking over
  // only adds the flag to the same authorization request.
  const handleGoogleSignIn = async ({ takeOver = false } = {}) => {
    if (googleBusy || busy || cooldownActive || !googleChecked) return;
    if (!googleEnabled) {
      setGoogleStatus({
        tone: TONE.error,
        title: "Google sign-in unavailable",
        message: "Google sign-in is not configured on the server yet. Sign in with your email and password instead, or set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URIS in backend/.env.local and restart the backend.",
      });
      return;
    }
    setEmailError("");
    setPasswordFailure(null);
    setPasswordShaking(false);
    setGoogleStatus(null);
    setGoogleBusy(true);
    try {
      await startGoogleAuth({ mode: "login", takeOver });
      // In Electron the auth window handles completion and reloads main window.
      if (typeof window !== "undefined" && window.desktopAPI?.isElectron) {
        setGoogleBusy(false);
      }
    } catch (err) {
      setGoogleBusy(false);
      // Never print the raw desktop/IPC error: keep the notice short so it
      // cannot grow and break the login card.
      setGoogleStatus({
        tone: TONE.error,
        title: "Google sign-in failed",
        message: friendlyGoogleAuthError(err, "Could not start Google sign-in. Please try again."),
      });
    }
  };

  const handleResend = async () => {
    if (busy || !pending) return;
    setBusy(true);
    try {
      await resendVerification(pending);
      setStatus(resendOutcome(pending));
      // The PIN is typed on the confirmation screen, not here.
      navigate(`/verify?email=${encodeURIComponent(pending)}&sent=1`);
    } catch (err) {
      showError(err.message, { key: "login-resend" });
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && view !== "recent") handleLogin();
  };

  const removeRecentAccount = (emailToRemove) => {
    setRecentAccounts((prev) => {
      const next = prev.filter(
        (a) => String(a?.email || "").toLowerCase() !== String(emailToRemove || "").toLowerCase()
      );
      persistRecentAccounts(next);
      return next;
    });
  };

  const selectRecentAccount = (acct) => {
    setSelectedAccount(acct || null);
    setEmail(acct?.email || "");
    setEmailError("");
    setPassword("");
    setPasswordFailure(null);
    setView("password");
    setTimeout(() => passwordInputRef.current?.focus(), 0);
  };

  const useAnotherAccount = () => {
    setSelectedAccount(null);
    setEmail("");
    setEmailError("");
    setPassword("");
    setPasswordFailure(null);
    setView("email");
  };

  const backToRecent = () => {
    setSelectedAccount(null);
    setEmail("");
    setEmailError("");
    setPassword("");
    setPasswordFailure(null);
    setView("recent");
  };

  const recentInitial = (acct) => {
    const source = (acct?.name || acct?.email || "?").trim();
    return source ? source.charAt(0).toUpperCase() : "?";
  };

  // Password recovery is tied to the address the user is signing in with:
  // hand it to the reset screen instead of asking for it again there.
  const handleForgotPassword = () => {
    const result = validateRecoveryEmail(email);
    if (!result.ok) {
      setEmailError(result.message);
      return;
    }
    setEmailError("");
    navigate(`/reset-password?email=${encodeURIComponent(result.email)}`);
  };

  const fieldError = (message) =>
    message ? (
      <div className="login-error login-error-inline" role="alert">
        <AlertCircle size={14} aria-hidden="true" />
        <span>{message}</span>
      </div>
    ) : null;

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

          <div className="login-notice-slot">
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
              inlineAction={
                status.sessionConflict
                  ? {
                      label: busy
                        ? "Signing out other device..."
                        : "Sign out other device & sign in",
                      onClick: () => submitLogin({ takeOver: true }),
                      disabled: busy,
                    }
                  : null
              }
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

          {googleStatus && (
            <AccountStatusNotice
              tone={googleStatus.tone}
              title={googleStatus.title}
              message={googleStatus.message}
              onDismiss={() => setGoogleStatus(null)}
              inlineAction={
                googleStatus.code === "already_logged_in" && googleEnabled
                  ? {
                      label: googleBusy
                        ? "Signing out other device..."
                        : "Sign out other device & sign in with Google",
                      onClick: () => handleGoogleSignIn({ takeOver: true }),
                      disabled: googleBusy || !googleChecked,
                    }
                  : null
              }
            />
          )}

          {/* First-run install: the account registered first is the system
              administrator, activated without an email PIN. */}
          {searchParams.get("setup") === "admin" && (
            <AccountStatusNotice
              tone={TONE.success}
              title="Administrator account created"
              message="Sign in with the email and password you just registered. This account administers the system."
              onDismiss={() => navigate("/login", { replace: true })}
            />
          )}
          </div>

          {/* Backend-down notice from the route; every other error has one
              owner: field message, toast, or the account alert above. */}
          {backendDown && (
            <div className="login-error" role="alert">
              <AlertCircle size={14} aria-hidden="true" />
              <span>Can't reach the server. Check your connection and that the backend is running, then reload this page.</span>
            </div>
          )}

          {/* Recently used accounts (like Google/Facebook account picker) */}
          {view === "recent" && (
            <div style={{ marginBottom: "12px" }}>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-muted, #5d6b7e)", marginBottom: "6px" }}>
                Recently used
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {recentAccounts.map((acct) => (
                  <div
                    key={acct.email}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "8px 10px",
                      border: "1px solid var(--border-color, #e2e8f0)",
                      borderRadius: "8px",
                      background: "var(--bg-secondary, #ffffff)",
                      cursor: "pointer",
                    }}
                    onClick={() => selectRecentAccount(acct)}
                  >
                    {acct.picture ? (
                      <img
                        src={acct.picture}
                        alt=""
                        style={{ width: "32px", height: "32px", borderRadius: "50%", objectFit: "cover" }}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div
                        style={{
                          width: "32px",
                          height: "32px",
                          borderRadius: "50%",
                          background: "var(--primary-light, #e8f1fe)",
                          color: "var(--primary-color, #2563eb)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: "14px",
                        }}
                      >
                        {recentInitial(acct)}
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {acct.name && (
                        <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary, #0f172a)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {acct.name}
                        </div>
                      )}
                      <div style={{ fontSize: "12px", color: "var(--text-muted, #5d6b7e)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {acct.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeRecentAccount(acct.email);
                      }}
                      aria-label={`Remove ${acct.email}`}
                      style={{
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        color: "var(--text-muted, #5d6b7e)",
                        fontSize: "16px",
                        lineHeight: 1,
                        padding: "4px",
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={useAnotherAccount}
                style={{
                  marginTop: "8px",
                  width: "100%",
                  padding: "10px",
                  border: "1px dashed var(--border-color, #e2e8f0)",
                  borderRadius: "8px",
                  background: "transparent",
                  cursor: "pointer",
                  color: "var(--primary-color, #2563eb)",
                  fontWeight: 600,
                  fontSize: "14px",
                }}
              >
                Use another account
              </button>
            </div>
          )}

          {/* Selected account (password-only) */}
          {view === "password" && selectedAccount && (
            <div style={{ marginBottom: "12px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "10px 12px",
                  border: "1px solid var(--border-color, #e2e8f0)",
                  borderRadius: "8px",
                  background: "var(--bg-tertiary, #eef1f5)",
                  marginBottom: "10px",
                }}
              >
                {selectedAccount.picture ? (
                  <img
                    src={selectedAccount.picture}
                    alt=""
                    style={{ width: "36px", height: "36px", borderRadius: "50%", objectFit: "cover" }}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    style={{
                      width: "36px",
                      height: "36px",
                      borderRadius: "50%",
                      background: "var(--primary-light, #e8f1fe)",
                      color: "var(--primary-color, #2563eb)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 700,
                      fontSize: "15px",
                    }}
                  >
                    {recentInitial(selectedAccount)}
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {selectedAccount.name && (
                    <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary, #0f172a)" }}>
                      {selectedAccount.name}
                    </div>
                  )}
                  <div style={{ fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
                    {selectedAccount.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={backToRecent}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "var(--text-muted, #5d6b7e)",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  Not you?
                </button>
              </div>
            </div>
          )}

          {/* Email field */}
          {view === "email" && (
            <div className="login-field">
            <div
              className={`login-input-group floating-input${
                emailError ? " login-input-invalid" : ""
              }`}
            >
              <Mail size={16} className="login-input-icon" />
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailError("");
                }}
                onKeyDown={handleKeyDown}
                placeholder=" "
                className="login-input"
                required
              />

              <label className="floating-label">
                Email address
              </label>
            </div>
            {fieldError(emailError)}
          </div>
          )}

          {/* Password field */}
          {(view === "email" || view === "password") && (
          <form
            className="login-field"
            style={{ marginBottom: "8px" }}
            onSubmit={(e) => e.preventDefault()}
          >
            <div
              className={`login-input-group floating-input${
                passwordFailure ? " login-input-invalid" : ""
              }${passwordShaking ? " login-password-shaking" : ""}`}
            >

                <Lock size={16} className="login-input-icon" />

                <input
                    ref={passwordInputRef}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setPasswordFailure(null);
                      setPasswordShaking(false);
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder=" "
                    className="login-input"
                    required
                />

                <label className="floating-label">
                  Password
                </label>

                 <button
                    type="button"
                    className="login-toggle-icon"
                    onClick={(e) => {
                    setShowPassword(!showPassword);
                    e.currentTarget.blur();
                  }}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>

            </div>
            {fieldError(passwordFailure?.message)}
          </form>
          )}


          {/* Options row */}
          {(view === "email" || view === "password") && (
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
          )}

          {/* Login button */}
          {(view === "email" || view === "password") && (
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
          )}

          <div className="login-divider" aria-hidden="true">
            <span>OR</span>
          </div>
          {googleUnavailable && (
            <AccountStatusNotice
              tone={TONE.error}
              title="Google sign-in unavailable"
              message="Google sign-in is not configured on the server yet. Sign in with your email and password instead, or set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URIS in backend/.env.local and restart the backend."
            />
          )}
          <button
            type="button"
            className="login-google-button"
            onClick={() => handleGoogleSignIn()}
            disabled={googleBusy || busy || cooldownActive || !googleChecked}
            aria-busy={googleBusy}
            title={!googleChecked ? "Checking Google sign-in availability..." : (!googleEnabled ? "Google sign-in is not configured on the server yet. Sign in with your email and password instead." : "Continue with Google")}
          >
            <span className="login-google-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg">
                <path d="M21.805 10.023H12v3.955h5.627c-.243 1.27-.974 2.346-2.074 3.067v2.547h3.357c1.965-1.81 3.098-4.477 3.098-7.645 0-.737-.066-1.446-.203-1.924Z" fill="#4285F4"/>
                <path d="M12 22c2.7 0 4.965-.895 6.62-2.408l-3.357-2.547c-.93.624-2.12.993-3.263.993-2.51 0-4.636-1.694-5.395-3.971H3.14v2.63A10 10 0 0 0 12 22Z" fill="#34A853"/>
                <path d="M6.605 14.067A6.004 6.004 0 0 1 6.293 12c0-.718.124-1.414.312-2.067V7.303H3.14A10 10 0 0 0 2 12c0 1.614.386 3.14 1.14 4.697l3.465-2.63Z" fill="#FBBC05"/>
                <path d="M12 5.962c1.468 0 2.787.505 3.824 1.497l2.866-2.866C16.96 2.985 14.695 2 12 2A10 10 0 0 0 3.14 7.303l3.465 2.63C7.364 7.656 9.49 5.962 12 5.962Z" fill="#EA4335"/>
              </svg>
            </span>
            <span>{googleBusy ? "Continuing with Google..." : "Continue with Google"}</span>
          </button>

          <div className="login-register-row">
              <span>Don't have an account?</span>

                  <button
                    type="button"
                    className="login-register-link"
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
