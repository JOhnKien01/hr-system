import { Building2 } from "lucide-react";

// Overview header: tinted building tile, the unit label, the code
// in large type and the full name after a vertical divider.
export default function OrganizationalUnitHeader({ unit }) {
  return (
    <header className="ou-header">
      <span className="ou-header-icon" aria-hidden="true">
        <Building2 size={20} />
      </span>

      <div className="ou-header-copy">
        <span className="ou-header-label">
          {unit.headerLabel ?? "Organizational Unit"}
        </span>

        <div className="ou-header-id">
          <span className="ou-header-code">{unit.code}</span>
          <span className="ou-header-divider" aria-hidden="true" />
          <span className="ou-header-name">{unit.name}</span>
        </div>
      </div>
    </header>
  );
}
