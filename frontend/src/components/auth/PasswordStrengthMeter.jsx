import { Check, Circle } from "lucide-react";

import {
  PASSWORD_RULES,
  passwordRequirements,
  passwordStrength,
  passwordStrengthPercent,
} from "../../utils/passwordRules";

import "../../styles/components/PasswordStrengthMeter.css";

export default function PasswordStrengthMeter({ password, idPrefix = "pw" }) {
  const value = String(password || "");
  if (value.length === 0) return null;

  const checks = passwordRequirements(value);
  const strength = passwordStrength(value);
  const strengthPercent = passwordStrengthPercent(value);
  const strengthKey = strength ? strength.toLowerCase() : "";

  return (
    <div className="pw-strength-meter" aria-live="polite">
      <div className="pw-strength-header">
        <span id={`${idPrefix}-strength-label`}>Password Strength</span>
        <span className={`pw-strength-text ${strengthKey ? `is-${strengthKey}` : ""}`}>
          {strength}
        </span>
      </div>

      <div
        className="pw-strength-bar"
        role="progressbar"
        aria-valuenow={Math.round(strengthPercent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-labelledby={`${idPrefix}-strength-label`}
      >
        <div
          className={`pw-strength-progress ${strengthKey ? `is-${strengthKey}` : ""}`}
          style={{ width: `${strengthPercent}%` }}
        />
      </div>

      <div className="pw-requirements" aria-label="Password requirements">
        {PASSWORD_RULES.map((rule) => {
          const met = checks[rule.key];
          return (
            <div
              key={rule.key}
              className={`pw-requirement ${met ? "is-met" : ""}`}
            >
              {met ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
              <span>{rule.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
