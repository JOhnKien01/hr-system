// =========================================================
// ORGANIZATIONAL UNIT / PLANTILLA MOCK DATA
//
// Frontend-only source for the Organizational Unit dashboard.
// Supplied unit totals are separate from the currently loaded
// plantilla records; occupancy and distributions use loaded records only.
// Replace ORGANIZATIONAL_UNITS with the API response later; the shape is:
//
//   { code, name, totalPlantillaItems, plantillaItems: [
//       { id, itemNumber, positionTitle, levelCode, status }
//   ]}
//
// `levelCode` is one of POSITION_LEVELS[].code and `status`
// is "Occupied" or "Vacant".
// =========================================================

export const POSITION_LEVELS = [
  { code: "K", name: "Key", color: "#2563eb" },
  { code: "T", name: "Technical", color: "#16a34a" },
  { code: "S", name: "Support to Technical", color: "#f59e0b" },
  { code: "A", name: "Administrative", color: "#7c3aed" },
];

// The supplied total is authoritative; plantillaItems contains
// only records currently available to display in this mock dashboard.
const UNIT_SPECS = [
  {
    code: "44.0000",
    name: "Cordillera Administrative Region (DOTr - CAR)",
    totalPlantillaItems: 27,
  },
  {
    code: "45.0000",
    name: "Office of the Regional Director",
    totalPlantillaItems: 8,
  },
  {
    code: "46.0000",
    name: "Finance and Administrative Division",
    totalPlantillaItems: 20,
  },
  {
    code: "47.0000",
    name: "Technical Services Group",
    totalPlantillaItems: 24,
  },
  {
    code: "48.0000",
    name: "Land Transportation Office - Region I",
    totalPlantillaItems: 35,
  },
  {
    code: "49.0000",
    name: "Class C District Office, Lamut, Ifugao/Land Transportation Office - Region II",
    totalPlantillaItems: 15,
  },
  {
    code: "49.1000",
    name: "Class D District Office, Apayao",
    totalPlantillaItems: 8,
  },
  {
    code: "50.0000",
    name: "Telecommunications Office - Region I",
    totalPlantillaItems: 10,
  },
  {
    code: "51.0000",
    name: "Telecommunications Office - Region II",
    totalPlantillaItems: 3,
  },
];

// The five records currently available for 44.0000. Other units do
// not have loaded item records in this frontend mock.
const FEATURED_ITEMS = {
  "44.0000": [
    {
      itemNumber: "OSEC-DOTRb-AG1-98-2017",
      positionTitle: "AGRICULTURIST I, EO 366",
      levelCode: "T",
      status: "Occupied",
    },
    {
      itemNumber: "OSEC-DOTRb-ARPOI-99-2017",
      positionTitle: "AGRARIAN REFORM PROGRAM OFFICER I, EO 366",
      levelCode: "T",
      status: "Occupied",
    },
    {
      itemNumber: "OSEC-DOTRb-ADAS3-116-2017",
      positionTitle: "ADMINISTRATIVE ASSISTANT III",
      levelCode: "A",
      status: "Vacant",
    },
    {
      itemNumber: "OSEC-DOTRb-CEO3-1-2018",
      positionTitle: "COMMUNICATIONS EQUIPMENT OPERATOR III",
      levelCode: "T",
      status: "Occupied",
    },
    {
      itemNumber: "OSEC-DOTRb-CEO3-92-2017",
      positionTitle: "COMMUNICATIONS EQUIPMENT OPERATOR III",
      levelCode: "T",
      status: "Occupied",
    },
  ],
};

export const ORGANIZATIONAL_UNITS = UNIT_SPECS.map((spec) => ({
  ...spec,
  plantillaItems: (FEATURED_ITEMS[spec.code] ?? []).map((item, index) => ({
    id: `${spec.code}-item-${index + 1}`,
    ...item,
  })),
}));

// The "All Data" selection. Its total is the sum of the supplied unit totals;
// its records are the union of whatever each unit currently has loaded, one
// row per record id, so nothing is counted twice or invented for the items
// that are not loaded yet.
export const ALL_DATA_CODE = "ALL";

const combinePlantillaItems = () => {
  const seen = new Set();

  return ORGANIZATIONAL_UNITS.flatMap((unit) => unit.plantillaItems).filter(
    (item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    },
  );
};

export const ALL_ORGANIZATIONAL_UNITS = {
  code: ALL_DATA_CODE,
  name: "All Organizational Units",
  // Sidebar uses the shorter label and the explanatory subtitle.
  sidebarLabel: "All Data",
  sidebarSubtitle: "All Organizational Units Combined",
  headerLabel: "Organizational Units",
  unitCount: ORGANIZATIONAL_UNITS.length,
  totalPlantillaItems: ORGANIZATIONAL_UNITS.reduce(
    (total, unit) => total + unit.totalPlantillaItems,
    0,
  ),
  plantillaItems: combinePlantillaItems(),
  isAll: true,
};

export const UNIT_SELECTIONS = [ALL_ORGANIZATIONAL_UNITS, ...ORGANIZATIONAL_UNITS];

export const findOrganizationalUnit = (code) =>
  code === ALL_DATA_CODE
    ? ALL_ORGANIZATIONAL_UNITS
    : ORGANIZATIONAL_UNITS.find((unit) => unit.code === code) ??
      ORGANIZATIONAL_UNITS[0];

// One decimal place, with a bare integer when the rate lands on
// a whole number (100% / 80% / 77.3%).
export const formatRate = (rate) => {
  if (!Number.isFinite(rate)) return "0%";
  const rounded = Math.round(rate * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
};

export const formatDistributionPercent = (value, total) =>
  `${(total > 0 ? (value / total) * 100 : 0).toFixed(1)}%`;

// Occupancy and level breakdowns describe only the records currently loaded.
// includeEmptyLevels keeps all four position levels on screen (used by the
// combined "All Data" view, whose records may not cover every level).
export const summarizePlantillaItems = (
  unit,
  { includeEmptyLevels = false } = {},
) => {
  const plantillaItems = unit.plantillaItems;
  const loadedRecordCount = plantillaItems.length;
  const occupied = plantillaItems.filter(
    (item) => item.status === "Occupied",
  ).length;
  const vacant = loadedRecordCount - occupied;

  const levels = POSITION_LEVELS.map((level) => {
    const levelItems = plantillaItems.filter(
      (item) => item.levelCode === level.code,
    );
    const levelOccupied = levelItems.filter(
      (item) => item.status === "Occupied",
    ).length;
    const levelTotal = levelItems.length;

    return {
      ...level,
      total: levelTotal,
      occupied: levelOccupied,
      vacant: levelTotal - levelOccupied,
      occupancyRate: levelTotal > 0 ? (levelOccupied / levelTotal) * 100 : 0,
    };
  });

  const isAll = Boolean(unit.isAll);

  return {
    totalPlantillaItems: unit.totalPlantillaItems,
    loadedRecordCount,
    occupied,
    vacant,
    occupancyRate:
      loadedRecordCount > 0 ? (occupied / loadedRecordCount) * 100 : 0,
    levels: includeEmptyLevels
      ? levels
      : levels.filter((level) => level.total > 0),
    // The donut's centre. A single unit reports the records it can show; the
    // combined view reports the supplied total and states how many of those
    // records are actually loaded, so 150 is never passed off as loaded data.
    donutTotal: isAll ? unit.totalPlantillaItems : loadedRecordCount,
    donutLabel: isAll ? "Total Items" : "Total",
    loadedNote: isAll
      ? `${loadedRecordCount} of ${unit.totalPlantillaItems} records loaded`
      : null,
  };
};
