import { AlertTriangle, CheckCircle2, MailCheck, XCircle } from "lucide-react";

import { TONE } from "../../utils/registrationStatus";
import "../../styles/components/AccountStatusNotice.css";

// Account status banner for the sign-in page.
//
// One component, four tones, so "your account was created but still needs a
// code" never borrows the red error styling reserved for real failures.
const TONE_ICON = {
  [TONE.pending]: MailCheck,
  [TONE.success]: CheckCircle2,
  [TONE.warning]: AlertTriangle,
  [TONE.error]: XCircle,
};

export default function AccountStatusNotice({
  tone = TONE.pending,
  title = "",
  message = "",
  email = "",
  actions = [],
  // A single sentence-level action ("Sign out other device & sign in"),
  // rendered as a word link at the end of the message instead of a button.
  //   { label, onClick, disabled? }
  inlineAction = null,
  onDismiss = null,
}) {
  const Icon = TONE_ICON[tone] || MailCheck;

  return (
    <div className={`account-notice account-notice-${tone}`} role="status" aria-live="polite">
      <div className="account-notice-head">
        <span className="account-notice-icon" aria-hidden="true">
          <Icon size={20} />
        </span>
      </div>

      <div className="account-notice-body">
        {title && <div className="account-notice-title">{title}</div>}
        {(message || inlineAction) && (
          <div className="account-notice-message">
            {message}
            {inlineAction && (
              <>
                {message ? " " : null}
                <button
                  type="button"
                  className="account-notice-inline-link"
                  onClick={inlineAction.onClick}
                  disabled={inlineAction.disabled}
                >
                  {inlineAction.label}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {email && (
        <div className="account-notice-email">
          <span className="account-notice-email-label">Sent to</span>
          <span className="account-notice-email-value">{email}</span>
        </div>
      )}

      {onDismiss && (
        <button
          type="button"
          className="account-notice-dismiss"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          ×
        </button>
      )}

      {actions.length > 0 && (
        <div className="account-notice-actions">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={`account-notice-button account-notice-button-${action.variant || "primary"}`}
              onClick={action.onClick}
              disabled={action.disabled}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
