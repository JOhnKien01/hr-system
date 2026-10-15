import { useState } from "react";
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

import { useAccount } from "../context/account";

import "../styles/pages/register.css";


// =========================================================
// REGISTER PAGE
// =========================================================

export default function Register() {

    const navigate = useNavigate();
    const { register: registerAccount } = useAccount();


    // =====================================================
    // FORM STATES
    // =====================================================

    const [username, setUsername] = useState("");

    const [firstName, setFirstName] = useState("");

    const [lastName, setLastName] = useState("");

    const [email, setEmail] = useState("");

    const [password, setPassword] = useState("");

    const [confirmPassword, setConfirmPassword] = useState("");

    const [submitting, setSubmitting] = useState(false);

    const [fieldErrors, setFieldErrors] = useState({});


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

    let passwordStrength;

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

    const handleRegister = (e) => {

        e.preventDefault();

        if (submitting) return;

        setError("");

        setSuccess("");

        setFieldErrors({});


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        const normalizedUsername = username.trim().toLowerCase();

        if (
            !normalizedUsername ||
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
        // SUBMIT TO BACKEND
        // =================================================

        setSubmitting(true);

        registerAccount({
            username: normalizedUsername,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim().toLowerCase(),
            password,
        })
            .then(() => {
                setSuccess(
                    "Registration successful. You can now sign in."
                );

                setUsername("");
                setFirstName("");
                setLastName("");
                setEmail("");
                setPassword("");
                setConfirmPassword("");

                setTimeout(() => {

                    navigate("/");

                }, 1500);
            })
            .catch((err) => {
                if (err.fields && typeof err.fields === "object") {
                    setFieldErrors(err.fields);
                }
                setError(
                    err.message || "Registration failed. Please try again."
                );
            })
            .finally(() => {
                setSubmitting(false);
            });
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
                                USERNAME
                            ================================================= */}

                            <div className="register-field">

                                <div className="register-input-group floating-input">

                                    <User
                                        size={16}
                                        className="register-input-icon"
                                    />


                                    <input
                                        type="text"
                                        value={username}
                                        onChange={(e) =>
                                            setUsername(
                                                e.target.value
                                            )
                                        }
                                        onKeyDown={handleKeyDown}
                                        placeholder=" "
                                        className="register-input"
                                        required
                                        autoComplete="username"
                                    />


                                    <label className="register-floating-label">

                                        Username

                                    </label>

                                </div>

                                {fieldErrors.username && (
                                    <div className="register-field-error">
                                        {fieldErrors.username}
                                    </div>
                                )}

                            </div>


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
                                        required
                                    />


                                    <label className="register-floating-label">

                                        Confirm Password

                                    </label>


                                    <button
                                        type="button"
                                        className="register-password-toggle"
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
                            ================================================= */}

                            <button
                                type="submit"
                                className="register-button"
                                disabled={submitting}
                            >

                                {submitting ? "Creating Account…" : "Create Account"}

                            </button>


                        </form>


                    </div>


                    {/* =================================================
                        LOGIN LINK
                    ================================================= */}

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