// =========================================================
// ORGANIZATIONAL OVERVIEW HELPERS
//
// Shared formatting and summary logic for the dashboard's
// Organizational Overview. The unit and plantilla data itself comes from
// GET /employees/organizational-units (organizational_units +
// plantilla_information); nothing here holds records.
// =========================================================

// Position levels used across the module. Codes and names mirror the
// position_level reference table; the colours drive the level pills, the
// donut chart and its legend.
export const POSITION_LEVELS = [
  { code: "K", name: "Key", color: "#2563eb" },
  { code: "T", name: "Technical", color: "#16a34a" },
  { code: "S", name: "Support to Technical", color: "#f59e0b" },
  { code: "A", name: "Administrative", color: "#7c3aed" },
];

// Any level the reference table carries that is not in POSITION_LEVELS still
// renders (with its API name) instead of dropping its records.
const FALLBACK_LEVEL_COLOR = "#64748b";

const levelOrder = (code) => {
  const index = POSITION_LEVELS.findIndex((level) => level.code === code);
  return index === -1 ? POSITION_LEVELS.length : index;
};

// One decimal place only when it carries information: 50% not 50.0%,
// 5.3% stays 5.3%. Shared by the donut labels, its legend and the PDF.
export const formatPercent = (percent) => {
  const value = Number(percent);
  if (!Number.isFinite(value)) return "0%";
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
};

// One decimal place, with a bare integer when the rate lands on
// a whole number (100% / 80% / 77.3%).
export const formatRate = (rate) => formatPercent(rate);

export const formatDistributionPercent = (value, total) =>
  formatPercent(total > 0 ? (value / total) * 100 : 0);

export const VACANT_COLOR = "#DC2626";

// Occupied positions by level plus one combined Vacant segment. Each share is
// against the unit's total plantilla items, so the segments always add up to
// the centre number. Used by both the dashboard donut and the PDF export.
export const positionLevelDistribution = (summary) => {
  const total = Number(summary?.recordCount) || 0;
  const vacant = Number(summary?.vacant) || 0;
  const share = (value) => (total > 0 ? (value / total) * 100 : 0);

  return [
    ...(summary?.levels || []).map((level) => {
      const value = Number(level.occupied) || 0;
      return {
        code: level.code,
        name: level.name,
        value,
        color: level.color,
        percent: share(value),
      };
    }),
    {
      code: "VACANT",
      name: "Vacant",
      value: vacant,
      color: VACANT_COLOR,
      percent: share(vacant),
    },
  ];
};

// Occupancy and level breakdowns for one unit, computed from the plantilla
// items the API returned for it. `totalPlantillaItems` is the unit's stored
// item count; the summaries below describe the items that were returned.
export const summarizePlantillaItems = (unit) => {
  const plantillaItems = unit?.plantillaItems ?? [];
  const recordCount = plantillaItems.length;
  const occupied = plantillaItems.filter((item) => item.status === "Occupied").length;
  const vacant = recordCount - occupied;

  const levelsByCode = new Map();
  for (const item of plantillaItems) {
    const code = item.levelCode || "";

    if (!levelsByCode.has(code)) {
      const known = POSITION_LEVELS.find((level) => level.code === code);

      levelsByCode.set(code, {
        code,
        // `||` (not `??`) so a blank API name falls back to the known label.
        name: item.levelName || known?.name || code || "Unspecified",
        color: known?.color ?? FALLBACK_LEVEL_COLOR,
        total: 0,
        occupied: 0,
        vacant: 0,
        occupancyRate: 0,
      });
    }

    const level = levelsByCode.get(code);
    level.total += 1;
    if (item.status === "Occupied") level.occupied += 1;
  }

  const levels = [...levelsByCode.values()]
    .sort((a, b) => levelOrder(a.code) - levelOrder(b.code))
    .map((level) => ({
      ...level,
      vacant: level.total - level.occupied,
      occupancyRate: level.total > 0 ? (level.occupied / level.total) * 100 : 0,
    }));

  return {
    totalPlantillaItems: unit?.totalPlantillaItems ?? recordCount,
    recordCount,
    occupied,
    vacant,
    occupancyRate: recordCount > 0 ? (occupied / recordCount) * 100 : 0,
    levels,
  };
};
