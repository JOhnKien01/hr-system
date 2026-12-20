import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, MailCheck, MailWarning } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/VerifyEmail.css";
import dotrLogo from "../assets/Dotr_logo.png";

import { verifyEmail, resendVerification } from "../api/authApi";
import { createSubmitLock } from "../utils/submitLock";
import { maskEmail } from "../utils/maskEmail";

// ─────────────────────────────────────────────────────────────────────────────
// Email confirmation screen — the user types the 6-digit PIN that was mailed
// to them. There is no verification LINK: the code only exists in the inbox,
// so the account stays pending until it is entered here.
//
//   /verify?email=<address>&sent=1   code was sent
//   /verify?email=<address>&sent=0   the account is pending but the mail
//                                    service failed — the PIN input stays
//                                    disabled until a code is really sent.
// ─────────────────────────────────────────────────────────────────────────────

export default function VerifyEmail() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (typeof window !== "undefined" && window.desktopAPI?.appReady) {
      try { window.desktopAPI.appReady(); } catch { /* desktop bridge unavailable */ }
    }
  }, []);

  const emailFromUrl = (searchParams.get("email") || "").trim().toLowerCase();
  const sentAtStart = searchParams.get("sent") !== "0";

  const [email, setEmail] = useState(emailFromUrl);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [codeSent, setCodeSent] = useState(sentAtStart);
  const [countdown, setCountdown] = useState(sentAtStart ? 60 : 0);
  const [verified, setVerified] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const timerRef = useRef(null);
  // Authoritative in-flight flag (state alone is too late for a same-tick
  // double click).
  const submitLock = useRef(createSubmitLock()).current;

  // Countdown for the Resend action.
  useEffect(() => {
    if (countdown <= 0) return undefined;
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [countdown]);

  const handleVerify = async () => {
    // Validate BEFORE taking the lock, so a rejected input never strands it.
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Please enter a valid 6-digit code.");
      return;
    }
    // Same-tick guard: a fast double click or repeated Enter must not send
    // two verification requests.
    if (!submitLock.start()) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const normalized = email.trim().toLowerCase();
      const data = await verifyEmail({ email: normalized, code });
      // The account is verified, but it still waits for an administrator to
      // approve it before sign-in is allowed.
      setVerified(true);
      setSuccess(data?.message || "Email verified. Your account is waiting for administrator approval before you can sign in.");
    } catch (err) {
      setError(err.message || "Verification failed. Please try again.");
    } finally {
      submitLock.finish();
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (!submitLock.start()) return;
    if (countdown > 0 || !email.trim()) {
      submitLock.finish();
      return;
    }
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await resendVerification(email.trim().toLowerCase());
      setCodeSent(true);
      setCountdown(60);
      setSuccess("A new verification code has been sent.");
    } catch (err) {
      setError(err.message || "Could not resend the verification code.");
    } finally {
      submitLock.finish();
      setBusy(false);
    }
  };

  const masked = maskEmail(email);

  return (
    <>
      <Helmet>
        <title>Verify Your Email | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="verify-page">
        <div className="verify-wrapper">
          <div className="verify-card">
            {/* Header: small logo + a small status icon */}
            <div className="verify-head">
              <img src={dotrLogo} alt="DOTr Logo" className="verify-logo" />
              <span
                className={`verify-icon${
                  verified ? " verify-icon-success" : codeSent ? "" : " verify-icon-warning"
                }`}
                aria-hidden="true"
              >
                {verified ? (
                  <CheckCircle2 size={18} />
                ) : codeSent ? (
                  <MailCheck size={18} />
                ) : (
                  <MailWarning size={18} />
                )}
              </span>
            </div>

            <h1 className="verify-title">{verified ? "Email verified" : "Verify your email"}</h1>
            <p className="verify-subtitle">
              {verified
                ? "Your account is waiting for administrator approval. You can sign in after it is approved."
                : "Enter the 6-digit code sent to your email."}
            </p>

            {/* The destination address appears exactly once */}
            {!verified && !editingEmail && (
              <div className="verify-target">
                Code sent to <strong>{masked}</strong>
              </div>
            )}

            {!codeSent && !verified && (
              <div className="verify-alert verify-alert-warning">
                We couldn&apos;t send the code yet. Use “Resend code” below to try again.
              </div>
            )}

            {error && <div className="verify-alert verify-alert-error">{error}</div>}
            {success && <div className="verify-alert verify-alert-success">{success}</div>}

            {!verified && (
              <>
                {editingEmail && (
                  <div className="verify-field">
                    <input
                      type="email"
                      className="verify-input"
                      placeholder="Email address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={busy}
                    />
                  </div>
                )}

                <div className="verify-field">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className={`verify-input verify-pin${error ? " verify-input-error" : ""}`}
                    placeholder="000000"
                    value={code}
                    disabled={!codeSent || busy}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                      if (pasted) {
                        e.preventDefault();
                        setCode(pasted);
                      }
                    }}
                  />
                </div>

                <button
                  type="button"
                  className="verify-button"
                  onClick={handleVerify}
                  disabled={busy || !codeSent || code.length !== 6}
                  aria-busy={busy}
                >
                  {busy && <span className="spinner" aria-hidden="true" />}
                  {busy ? "Verifying..." : "Verify Email"}
                </button>

                <div className="verify-actions">
                  <button
                    type="button"
                    className="verify-link"
                    onClick={handleResend}
                    disabled={busy || countdown > 0}
                  >
                    {countdown > 0 ? `Resend code in ${countdown}s` : "Resend code"}
                  </button>
                  <span className="verify-divider" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    className="verify-link"
                    onClick={() => {
                      setEditingEmail((prev) => !prev);
                      setError("");
                    }}
                    disabled={busy}
                  >
                    {editingEmail ? "Keep this email" : "Change email"}
                  </button>
                </div>
              </>
            )}

            {verified && (
              <button
                type="button"
                className="verify-button"
                onClick={() =>
                  navigate("/", {
                    state: {
                      accountStatus: {
                        tone: "pending",
                        title: "Email verified",
                        message: "Your account is waiting for administrator approval. You can sign in after it is approved.",
                        email,
                        needsVerification: false,
                      },
                      email,
                    },
                  })
                }
              >
                Continue to Sign In
              </button>
            )}

            {!verified && (
              <div className="verify-actions">
                <button type="button" className="verify-link" onClick={() => navigate("/")}>
                  Back to Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
