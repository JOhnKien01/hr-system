import { useState, useRef } from "react";
import { Helmet } from "react-helmet-async";
import {
    Eye,
    EyeOff,
    Mail,
    Lock,
    User,
    Check,
    Circle,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import dotrLogo from "../assets/Dotr_logo.png";

import { registerAccount } from "../api/authApi";
import { createSubmitLock } from "../utils/submitLock";

import "../styles/pages/register.css";


// =========================================================
// REGISTER PAGE
// =========================================================

export default function Register() {

    const navigate = useNavigate();


    // =====================================================
    // FORM STATES
    // =====================================================

    const [firstName, setFirstName] = useState("");

    const [lastName, setLastName] = useState("");

    const [email, setEmail] = useState("");

    const [password, setPassword] = useState("");

    const [confirmPassword, setConfirmPassword] = useState("");


    // =====================================================
    // PASSWORD VISIBILITY
    // =====================================================

    const [showPassword, setShowPassword] = useState(false);

    const [showConfirmPassword, setShowConfirmPassword] =
        useState(false);


    // =====================================================
    // ERROR
    // =====================================================

    const [error, setError] = useState("");

    const [success, setSuccess] = useState("");

    const [busy, setBusy] = useState(false);

    // The authoritative "a request is already running" flag. React state is
    // too late for two clicks in the same tick, so the lock decides and the
    // state only drives the UI.
    const submitLock = useRef(createSubmitLock()).current;

    const [registeredEmail, setRegisteredEmail] = useState("");


    // =====================================================
    // PASSWORD REQUIREMENTS
    // =====================================================

    const passwordRequirements = {

        length: password.length >= 8,

        uppercase: /[A-Z]/.test(password),

        lowercase: /[a-z]/.test(password),

        number: /[0-9]/.test(password),

        special: /[@#$%^&*!]/.test(password),

    };


    // =====================================================
    // PASSWORD SCORE
    // =====================================================

    const passwordScore =
        Object.values(passwordRequirements)
            .filter(Boolean)
            .length;


    // =====================================================
    // PASSWORD STRENGTH
    // =====================================================

    let passwordStrength = "";

    if (passwordScore === 0) {

        passwordStrength = "";

    } else if (passwordScore <= 2) {

        passwordStrength = "Weak";

    } else if (passwordScore <= 4) {

        passwordStrength = "Medium";

    } else {

        passwordStrength = "Strong";

    }


    // =====================================================
    // PASSWORD STRENGTH PERCENTAGE
    // =====================================================

    const passwordStrengthPercent =
        (passwordScore / 5) * 100;


    // =====================================================
    // REGISTER
    // =====================================================

    const handleRegister = async (e) => {

        e.preventDefault();

        // Guard BEFORE any state update: a second click (or an Enter key
        // press) in the same tick must not start a second request.
        if (!submitLock.start()) return;

        setError("");

        setSuccess("");


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        if (
            !firstName.trim() ||
            !lastName.trim() ||
            !email.trim() ||
            !password.trim() ||
            !confirmPassword.trim()
        ) {

            setError(
                "Please complete all required fields."
            );

            return;
        }


        // =================================================
        // EMAIL VALIDATION
        // =================================================

        const emailPattern =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailPattern.test(email)) {

            setError(
                "Please enter a valid email address."
            );

            return;
        }


        // =================================================
        // PASSWORD VALIDATION
        // =================================================

        const isPasswordValid =
            Object.values(passwordRequirements)
                .every(Boolean);

        if (!isPasswordValid) {

            setError(
                "Please meet all password requirements."
            );

            return;
        }


        // =================================================
        // CONFIRM PASSWORD
        // =================================================

        if (password !== confirmPassword) {

            setError(
                "Passwords do not match."
            );

            return;
        }


        // =================================================
        // REAL REGISTRATION — the backend validates again,
        // hashes the password, stores the account as PENDING
        // and emails a 6-digit code via the existing Gmail
        // configuration.
        // =================================================

        setBusy(true);


        try {
            const data = await registerAccount({
                firstName,
                lastName,
                email,
                password,
                confirmPassword,
            });

            setFirstName("");
            setLastName("");
            setPassword("");
            setConfirmPassword("");

            setRegisteredEmail(email.trim().toLowerCase());
            setSuccess(data.message || "Registration successful.");

            // The account is created PENDING either way. The confirmation
            // screen owns the PIN entry and the resend action, so the user
            // always lands there — with a warning when the code could not be
            // sent yet.
            navigate(
                `/verify?email=${encodeURIComponent(email.trim().toLowerCase())}` +
                `&sent=${data.emailSent ? "1" : "0"}`
            );

        } catch (err) {

            // A failure (network, timeout, validation, duplicate) leaves the
            // form exactly as it was so the user can correct and retry.
            setError(err.message || "Registration failed. Please try again.");

        } finally {

            // Always release the lock and restore the button, so the
            // indicator can never get stuck.
            submitLock.finish();

            setBusy(false);

        }
    };


    // =====================================================
    // ENTER KEY
    // =====================================================

    const handleKeyDown = (e) => {

        if (e.key === "Enter") {

            // Form submit handles Enter automatically.
            return;
        }
    };


    // =====================================================
    // PAGE
    // =====================================================

    return (
        <>
            <Helmet>

                <title>
                    Register | DOTr Human Resource Information System
                </title>

                <meta
                    name="description"
                    content="Create an account for the DOTr Human Resource Information System."
                />

            </Helmet>


            <div className="register-page">

                <div className="register-wrapper">


                    {/* =================================================
                        CARD
                    ================================================= */}

                    <div className="register-card">


                        {/* =================================================
                            HEADER
                        ================================================= */}

                        <div className="register-header">


                            <div className="register-icon-badge">

                                <img
                                    src={dotrLogo}
                                    alt="DOTr Logo"
                                    className="register-logo"
                                />

                            </div>


                            <div className="register-title">

                                Create an Account

                            </div>


                            <div className="register-subtitle">

                                Register to access the DOTr Human Resource Information System

                            </div>

                        </div>


                        {/* =================================================
                            ERROR
                        ================================================= */}

                        {error && (

                            <div className="register-error">

                                {error}

                            </div>

                        )}


                        {/* =================================================
                            SUCCESS
                        ================================================= */}

                        {success && (

                            <div className="register-success">

                                {success}

                            </div>

                        )}



                        {/* =================================================
                            FORM
                        ================================================= */}

                        <form
                            className="register-form"
                            onSubmit={handleRegister}
                        >


                            {/* =================================================
                                FIRST NAME
                            ================================================= */}

                            <div className="register-field">

                                <div className="register-input-group floating-input">

                                    <User
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type="text"
                                        value={firstName}
                                        onChange={(e) =>
                                            setFirstName(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input"
                                        disabled={busy}
                                        required
                                    />


                                    <label className="register-floating-label">

                                        First Name

                                    </label>

                                </div>

                            </div>


                            {/* =================================================
                                LAST NAME
                            ================================================= */}

                            <div className="register-field">

                                <div className="register-input-group floating-input">

                                    <User
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type="text"
                                        value={lastName}
                                        onChange={(e) =>
                                            setLastName(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input"
                                        disabled={busy}
                                        required
                                    />


                                    <label className="register-floating-label">

                                        Last Name

                                    </label>

                                </div>

                            </div>


                            {/* =================================================
                                EMAIL
                            ================================================= */}

                            <div className="register-field">

                                <div className="register-input-group floating-input">

                                    <Mail
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) =>
                                            setEmail(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input"
                                        disabled={busy}
                                        required
                                    />


                                    <label className="register-floating-label">

                                        Email Address

                                    </label>

                                </div>

                            </div>


                            {/* =================================================
                                PASSWORD
                            ================================================= */}

                            <div className="register-field">


                                <div
                                    className={`register-input-group register-password-group floating-input ${
                                        passwordStrength
                                            ? `password-${passwordStrength.toLowerCase()}`
                                            : ""
                                    }`}
                                >


                                    <Lock
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type={
                                            showPassword
                                                ? "text"
                                                : "password"
                                        }
                                        value={password}
                                        onChange={(e) =>
                                            setPassword(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input register-password-input"
                                        required
                                    />


                                    <label className="register-floating-label">

                                        Password

                                    </label>


                                    <button
                                        type="button"
                                        className="register-password-toggle"
                                        disabled={busy}
                                        onClick={() =>
                                            setShowPassword(
                                                !showPassword
                                            )
                                        }
                                        aria-label={
                                            showPassword
                                                ? "Hide password"
                                                : "Show password"
                                        }
                                    >

                                        {showPassword ? (
                                            <EyeOff size={18} />
                                        ) : (
                                            <Eye size={18} />
                                        )}

                                    </button>

                                </div>


                                {/* =================================================
                                    PASSWORD STRENGTH
                                ================================================= */}

                                {password.length > 0 && (

                                    <div className="register-password-strength">


                                        {/* STRENGTH HEADER */}

                                        <div className="register-strength-header">

                                            <span>
                                                Password Strength
                                            </span>


                                            <span
                                                className={`register-strength-text ${
                                                    passwordStrength
                                                        ? `strength-${passwordStrength.toLowerCase()}`
                                                        : ""
                                                }`}
                                            >

                                                {passwordStrength}

                                            </span>

                                        </div>


                                        {/* PROGRESS BAR */}

                                        <div className="register-strength-bar">

                                            <div
                                                className={`register-strength-progress ${
                                                    passwordStrength
                                                        ? `progress-${passwordStrength.toLowerCase()}`
                                                        : ""
                                                }`}
                                                style={{
                                                    width: `${passwordStrengthPercent}%`,
                                                }}
                                            />

                                        </div>


                                        {/* PASSWORD REQUIREMENTS */}

                                        <div className="register-password-requirements">


                                            {/* 8 CHARACTERS */}

                                            <div
                                                className={`register-password-requirement ${
                                                    passwordRequirements.length
                                                        ? "requirement-valid"
                                                        : ""
                                                }`}
                                            >

                                                {passwordRequirements.length ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Circle size={14} />
                                                )}

                                                <span>
                                                    8 Chars
                                                </span>

                                            </div>


                                            {/* UPPERCASE */}

                                            <div
                                                className={`register-password-requirement ${
                                                    passwordRequirements.uppercase
                                                        ? "requirement-valid"
                                                        : ""
                                                }`}
                                            >

                                                {passwordRequirements.uppercase ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Circle size={14} />
                                                )}

                                                <span>
                                                    A-Z
                                                </span>

                                            </div>


                                            {/* LOWERCASE */}

                                            <div
                                                className={`register-password-requirement ${
                                                    passwordRequirements.lowercase
                                                        ? "requirement-valid"
                                                        : ""
                                                }`}
                                            >

                                                {passwordRequirements.lowercase ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Circle size={14} />
                                                )}

                                                <span>
                                                    a-z
                                                </span>

                                            </div>


                                            {/* NUMBER */}

                                            <div
                                                className={`register-password-requirement ${
                                                    passwordRequirements.number
                                                        ? "requirement-valid"
                                                        : ""
                                                }`}
                                            >

                                                {passwordRequirements.number ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Circle size={14} />
                                                )}

                                                <span>
                                                    123
                                                </span>

                                            </div>


                                            {/* SPECIAL CHARACTER */}

                                            <div
                                                className={`register-password-requirement ${
                                                    passwordRequirements.special
                                                        ? "requirement-valid"
                                                        : ""
                                                }`}
                                            >

                                                {passwordRequirements.special ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Circle size={14} />
                                                )}

                                                <span>
                                                    @#$
                                                </span>

                                            </div>

                                        </div>

                                    </div>

                                )}

                            </div>


                            {/* =================================================
                                CONFIRM PASSWORD
                            ================================================= */}

                            <div className="register-field register-confirm-field">


                                <div
                                    className={`register-input-group floating-input ${
                                        confirmPassword &&
                                        password !== confirmPassword
                                            ? "confirm-password-error"
                                            : ""
                                    } ${
                                        confirmPassword &&
                                        password === confirmPassword
                                            ? "confirm-password-valid"
                                            : ""
                                    }`}
                                >


                                    <Lock
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type={
                                            showConfirmPassword
                                                ? "text"
                                                : "password"
                                        }
                                        value={confirmPassword}
                                        onChange={(e) =>
                                            setConfirmPassword(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input"
                                        disabled={busy}
                                        required
                                    />


                                    <label className="register-floating-label">

                                        Confirm Password

                                    </label>


                                    <button
                                        type="button"
                                        className="register-password-toggle"
                                        disabled={busy}
                                        onClick={() =>
                                            setShowConfirmPassword(
                                                !showConfirmPassword
                                            )
                                        }
                                        aria-label={
                                            showConfirmPassword
                                                ? "Hide confirm password"
                                                : "Show confirm password"
                                        }
                                    >

                                        {showConfirmPassword ? (
                                            <EyeOff size={18} />
                                        ) : (
                                            <Eye size={18} />
                                        )}

                                    </button>

                                </div>


                                {/* PASSWORD MATCH MESSAGE */}

                                {confirmPassword && (
                                    <div
                                        className={`register-confirm-message ${
                                            password === confirmPassword
                                                ? "confirm-valid"
                                                : "confirm-error"
                                        }`}
                                    >

                                        {password === confirmPassword
                                            ? "Passwords match."
                                            : "Passwords do not match."}

                                    </div>
                                )}

                            </div>


                            {/* =================================================
                                REGISTER BUTTON
                                Disabled while the request is in flight, with a
                                spinner so a second click is obviously a
                                no-op.
                            ================================================= */}

                            <button
                                type="submit"
                                className="register-button"
                                disabled={busy}
                                aria-busy={busy}
                            >

                                {busy ? (
                                    <>
                                        <span className="spinner" aria-hidden="true" />
                                        Creating Account...
                                    </>
                                ) : (
                                    "Create Account"
                                )}

                            </button>


                        </form>


                    </div>



{/* =================================================
                        LOGIN LINK
                    ================================================= */}

                    {registeredEmail && (
                        <p className="register-login">
                            Ready to sign in once verified?{" "}
                            <button type="button" onClick={() => navigate("/", { state: { email: registeredEmail } })} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline", font: "inherit" }}>
                                Go to sign in
                            </button>
                        </p>
                    )}

                    <p className="register-login">

                        Already have an account?{" "}

                        <Link to="/">

                            Sign In

                        </Link>

                    </p>


                </div>

            </div>
        </>
    );
}









