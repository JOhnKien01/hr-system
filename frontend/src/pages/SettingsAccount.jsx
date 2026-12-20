import { KeyRound, Lock } from "lucide-react";

import AccountSecurity from "../components/account/AccountSecurity";
import {
  SettingsPageHeader,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

import "../styles/pages/Settings.css";

export default function SettingsAccount() {
  return (
    <div className="settings-content-card">
      <SettingsPageHeader
        icon={<KeyRound size={18} />}
        title="Settings / Account"
      />

      <SettingsSection
        icon={<Lock size={16} />}
        title="Login Credentials"
        description="The email address you sign in with, and your account password."
        flush
      >
        <AccountSecurity />
      </SettingsSection>
    </div>
  );
}
