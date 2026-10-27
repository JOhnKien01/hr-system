// The exported History table. The page passes its own formatters so a row
// reads exactly like the list: same timestamp, action and status labels.
// The narrative and the affected employee get the widest columns — the
// reason the export exists is to see what was changed, for whom.
export function buildHistoryLogColumns({
  formatTimestamp,
  formatMethod,
  severityLabels,
}) {
  return [
    { label: "No.", weight: 4, get: (_, index) => String(index + 1) },
    {
      label: "Date/Time",
      weight: 20,
      get: (log) => formatTimestamp(log.timestamp),
    },
    {
      label: "Action",
      weight: 10,
      get: (log) => formatMethod(log.method, log.details?.action) || "—",
    },
    { label: "Description", weight: 44, get: (log) => log.description || "—" },
    { label: "Employee", weight: 18, get: (log) => log.employee || "—" },
    { label: "Performed By", weight: 16, get: (log) => log.actor || "—" },
    {
      label: "Status",
      weight: 12,
      get: (log) => severityLabels[log.severity] || log.severity || "—",
    },
  ];
}
