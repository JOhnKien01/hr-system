import { FileText, Layers, UserCheck, UserX } from "lucide-react";

// The supplied unit total is distinct from counts derived from loaded records.
export default function OrganizationalUnitStats({ summary }) {
  const stats = [
    {
      key: "total",
      label: "Total Plantilla Items",
      value: summary.totalPlantillaItems,
      Icon: Layers,
    },
    {
      key: "loaded",
      label: "Loaded Records",
      value: summary.loadedRecordCount,
      Icon: FileText,
    },
    {
      key: "occupied",
      label: "Occupied (loaded)",
      value: summary.occupied,
      Icon: UserCheck,
    },
    {
      key: "vacant",
      label: "Vacant (loaded)",
      value: summary.vacant,
      Icon: UserX,
    },
  ];

  return (
    <div className="ou-stats">
      {stats.map(({ key, label, value, Icon }) => (
        <div key={key} className={`ou-stat ou-stat--${key}`}>
          <span className="ou-stat-icon" aria-hidden="true">
            <Icon size={15} />
          </span>
          <span className="ou-stat-copy">
            <span className="ou-stat-label">{label}</span>
            <span className="ou-stat-value">{value}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
