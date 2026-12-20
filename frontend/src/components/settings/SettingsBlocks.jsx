import { AlertCircle, CheckCircle2, Info } from "lucide-react";

// Shared building blocks for every Settings category. They keep the page
// header, section cards, fields, notices and save bar identical across
// categories, so a new Settings page only supplies content.

export function SettingsPageHeader({ icon, title, description, actions }) {
  return (
    <div className="settings-page-head">
      <div className="settings-page-head-main">
        {icon && (
          <span className="settings-page-head-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="settings-page-head-text">
          <h2 className="settings-page-head-title">{title}</h2>
          {description && <p className="settings-page-head-desc">{description}</p>}
        </div>
      </div>
      {actions && <div className="settings-page-head-actions">{actions}</div>}
    </div>
  );
}

export function SettingsSection({ icon, title, description, actions, footer, flush = false, children }) {
  return (
    <section className="settings-section" aria-label={typeof title === "string" ? title : undefined}>
      {(title || description || actions) && (
        <header className="settings-section-header">
          <div className="settings-section-heading">
            {icon && (
              <span className="settings-section-icon" aria-hidden="true">
                {icon}
              </span>
            )}
            <div className="settings-section-heading-text">
              {title && <h3 className="settings-section-title">{title}</h3>}
              {description && <p className="settings-section-desc">{description}</p>}
            </div>
          </div>
          {actions && <div className="settings-section-actions">{actions}</div>}
        </header>
      )}
      <div className={`settings-section-body${flush ? " settings-section-body--flush" : ""}`}>
        {children}
      </div>
      {footer && <div className="settings-section-footer">{footer}</div>}
    </section>
  );
}

export function SettingsField({ id, label, hint, full = false, children }) {
  return (
    <div className={`settings-field${full ? " settings-field--full" : ""}`}>
      {label && (
        <label className="settings-field-label" htmlFor={id}>
          {label}
        </label>
      )}
      {children}
      {hint && <p className="settings-field-hint">{hint}</p>}
    </div>
  );
}

const NOTICE_ICON = { info: Info, success: CheckCircle2, error: AlertCircle };

export function SettingsNotice({ tone = "info", children }) {
  const Icon = NOTICE_ICON[tone] || Info;
  const role = tone === "error" ? "alert" : "status";
  return (
    <div className={`settings-notice settings-notice--${tone}`} role={role}>
      <Icon size={16} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function SettingsSaveBar({ title = "Unsaved changes", hint, dirty, children }) {
  // Hide the bar entirely when there are no pending changes, so it only
  // appears while the user has something to save or discard.
  if (dirty === false) return null;
  return (
    <div className="settings-save-bar">
      <div className="settings-save-bar-text">
        <span className="settings-save-bar-title">{title}</span>
        {hint && <span className="settings-save-bar-hint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
