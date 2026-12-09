import "../styles/pages/Settings.css";

// Reusable "Coming Soon" body for the Settings categories that are not yet
// implemented. Disabled preview items are clearly marked as unavailable.
export default function SettingsComingSoon({ title, description, items = [] }) {
  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">{title}</h2>
        <p className="settings-content-description">{description}</p>
      </div>

      <div className="settings-coming-soon">
        <span className="settings-coming-soon-pill">Coming Soon</span>
        <p className="settings-coming-soon-note">
          These options are previews of what will be available in a future update.
          They are not yet functional.
        </p>
      </div>

      {items.length > 0 && (
        <ul className="settings-preview-list">
          {items.map((item) => (
            <li key={item} className="settings-preview-item">
              <span className="settings-preview-dot" aria-hidden="true" />
              <span>{item}</span>
              <span className="settings-preview-tag">Unavailable</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
