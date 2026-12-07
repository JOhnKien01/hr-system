import { useRef, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

import "../../styles/components/SecurityPasscodeField.css";

/**
 * Security Passcode confirmation field — shared by the permanent-delete
 * confirmation dialogs.
 *
 * Controlled: the parent owns the value and the error text. The field never
 * stores, logs, or compares a value on its own.
 */
export default function SecurityPasscodeField({
  id = "securityPasscodeConfirm",
  label = "Security Passcode",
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
    <div className="security-passcode-confirm">
      <label htmlFor={id}>{label}</label>

      <div className={`security-passcode-confirm-field${error ? " is-invalid" : ""}`}>
        <Lock size={16} className="security-passcode-confirm-icon" aria-hidden="true" />

        <input
          ref={ref}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          placeholder="Enter your application lock passcode"
          autoComplete="off"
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
          className="security-passcode-confirm-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide Security Passcode" : "Show Security Passcode"}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {error && (
        <p id={errorId} className="security-passcode-confirm-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
