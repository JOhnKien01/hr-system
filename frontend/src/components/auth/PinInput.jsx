import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import "../../styles/components/SecurityPasscode.css";

const PIN_LENGTH = 6;
const FLASH_MS = 600;

export default function PinInput({
  id,
  label,
  value,
  onChange,
  onComplete,
  inputRef,
  disabled = false,
  autoFocus = false,
  error,
  visible: visibleProp,
}) {
  const inputsRef = useRef([]);
  const [internalVisible, setInternalVisible] = useState(false);
  const visible = visibleProp !== undefined ? visibleProp : internalVisible;
  const [flashIndex, setFlashIndex] = useState(null);
  const flashTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const digits = String(value ?? "").split("").concat(Array(PIN_LENGTH).fill("")).slice(0, PIN_LENGTH);

  const triggerFlash = (index) => {
    if (visible) return;
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setFlashIndex(index);
    flashTimerRef.current = setTimeout(() => setFlashIndex(null), FLASH_MS);
  };

  const focusIndex = (index) => {
    const el = inputsRef.current[index];
    if (el) el.focus();
  };

  const handleChange = (index, raw) => {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = digits.slice();
    next[index] = digit;
    const joined = next.join("").replace(/\s/g, "");
    onChange(joined.slice(0, PIN_LENGTH));
    if (digit) {
      triggerFlash(index);
      if (index < PIN_LENGTH - 1) {
        focusIndex(index + 1);
      }
      // Caller decides whether a completed PIN should auto-submit; PinInput
      // only reports that all six boxes are filled.
      if (next.every(Boolean)) onComplete?.(joined);
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace") {
      if (!digits[index] && index > 0) {
        const next = digits.slice();
        next[index - 1] = "";
        onChange(next.join("").slice(0, PIN_LENGTH));
        focusIndex(index - 1);
        e.preventDefault();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      focusIndex(index - 1);
    } else if (e.key === "ArrowRight" && index < PIN_LENGTH - 1) {
      focusIndex(index + 1);
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, PIN_LENGTH);
    if (pasted) {
      onChange(pasted);
      focusIndex(Math.min(pasted.length, PIN_LENGTH - 1));
      if (pasted.length === PIN_LENGTH) onComplete?.(pasted);
      e.preventDefault();
    }
  };

  return (
    <div className="security-passcode-field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className="pin-input-group" role="group" aria-label={label}>
        <Lock size={16} aria-hidden="true" className="security-passcode-input-icon" />
        <div className="pin-boxes">
          {Array.from({ length: PIN_LENGTH }).map((_, index) => (
            <input
              key={index}
              ref={(el) => {
                inputsRef.current[index] = el;
                if (index === 0 && inputRef) inputRef.current = el;
              }}
              id={index === 0 ? id : undefined}
              // Chrome's password manager warns when a form has more than three
              // password fields; mask a text input instead of using type=password.
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={1}
              value={digits[index] || ""}
              disabled={disabled}
              autoFocus={autoFocus && index === 0}
              autoComplete="one-time-code"
              className={`pin-box${visible || flashIndex === index ? "" : " pin-box--masked"}`}
              aria-label={`Digit ${index + 1}`}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              onFocus={(e) => e.target.select()}
            />
          ))}
        </div>
        <button
          type="button"
          className="security-passcode-toggle"
          aria-label={visible ? "Hide PIN" : "Show PIN"}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => {
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
            setFlashIndex(null);
            setInternalVisible((v) => !v);
          }}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {error && <p className="security-passcode-field-error" role="alert">{error}</p>}
    </div>
  );
}