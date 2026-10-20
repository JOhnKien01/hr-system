import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, MailCheck, MailX } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ResetPassword.css";
import dotrLogo from "../assets/Dotr_logo.png";

// Landing page for the verification email link — the backend validates the
// token and redirects here with ?ok=1 or ?error=1. This page only renders the
// verdict; it performs no auth logic of its own.
export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const ok = searchParams.get("ok") === "1";

  return (
    <>
      <Helmet>
        <title>{ok ? "Email Verified" : "Verification Needed"} | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="reset-page">
        <div className="reset-wrapper">
          <div className="reset-card">
            <div className="reset-header">
              <div className="reset-icon-badge">
                <img src={dotrLogo} alt="DOTr Logo" className="reset-logo" />
              </div>
              <div style={{ display: "flex", justifyContent: "center", margin: "6px 0" }}>
                {ok ? <MailCheck size={64} color="#24a148" /> : <MailX size={64} color="#c0392b" />}
              </div>
              <div className="reset-title">
                {ok ? "Email verified" : "Link invalid or expired"}
              </div>
              <div className="reset-subtitle">
                {ok
                  ? "Your account is active. Sign in now with your email and password."
                  : "This verification link is invalid, expired, or already used. Request a new one from the sign-in page."}
              </div>
            </div>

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
