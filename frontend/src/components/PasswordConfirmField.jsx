import { useRef, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

import "../styles/components/PasswordConfirmField.css";

/**
 * Account-password confirmation field — the same 44px lock-icon input with a
 * visibility toggle that Account Settings (My Profile) uses.
 *
 * Controlled: the parent owns the password value and the error text. The
 * password never leaves the component tree — it is not stored, logged, or
 * compared here; the server verifies it.
 */
export default function PasswordConfirmField({
  id = "passwordConfirm",
  label = "Confirm Your Password",
  value,
  onChange,
  error = "",
  disabled = false,
  inputRef,
  onEnter,
}) {
  const [visible, setVisible] = useState(false);
  const fallbackRef = useRef(null);
  const ref = inputRef || fallbackRef;
  const errorId = `${id}Error`;

  return (
    <div className="password-confirm">
      <label htmlFor={id}>{label}</label>

      <div className={`password-confirm-field${error ? " is-invalid" : ""}`}>
        <Lock size={16} className="password-confirm-icon" aria-hidden="true" />

        <input
          ref={ref}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          placeholder="Enter your account password"
          autoComplete="current-password"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onEnter?.();
            }
          }}
          disabled={disabled}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? errorId : undefined}
        />

        <button
          type="button"
          className="password-confirm-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {error && (
        <p id={errorId} className="password-confirm-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
