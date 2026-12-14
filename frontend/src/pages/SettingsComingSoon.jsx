import { Lock } from "lucide-react";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

import "../styles/pages/Settings.css";

// Reusable "Coming Soon" body for the Settings categories that are not yet
// implemented. Disabled preview items are clearly marked as unavailable.
export default function SettingsComingSoon({ title, description, items = [] }) {
  return (
    <div className="settings-content-card">
      <SettingsPageHeader
        icon={<Lock size={18} />}
        title={title}
        description={description}
        actions={<span className="settings-pill settings-pill--warning">Coming Soon</span>}
      />

      <SettingsNotice tone="info">
        These options are previews of what a future update will add. They do not work yet.
      </SettingsNotice>

      {items.length > 0 && (
        <SettingsSection title="Planned controls" flush>
          <ul className="settings-preview-list">
            {items.map((item) => (
              <li key={item} className="settings-preview-item">
                <span className="settings-preview-dot" aria-hidden="true" />
                <span>{item}</span>
                <span className="settings-preview-tag">Unavailable</span>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
    </div>
  );
}
