import { exportTemplatePDF } from "./exportTemplatePDF.js";
import { formatDisplayDate } from "./date.js";
import { formatEmployeeName } from "./display.js";
import { formatLongDate } from "./retirement.js";
import {
  POSITION_LEVELS,
  positionLevelDistribution,
} from "./organizationalUnits.js";

// =========================================================
// HUMAN RESOURCE DASHBOARD — PDF REPORT
//
// The dashboard's own numbers, laid out on the official
// letterhead (public/templates/Export-template.pdf — A4
// portrait): the summary figures, the selected organizational
// unit, the population rings, recent promotions, the birthday
// list and the retirement monitoring list.
//
// Everything here is computed from the state the dashboard
// already holds, so the report and the screen can never
// disagree. `buildOverviewReport` is pure and returns the
// blocks the letterhead renderer draws — which is what the
// tests check.
// =========================================================

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// THE SECTION TREE — the export modal's checklist.
//
// A section without `children` is a plain on/off block. A
// section with `children` is a disclosure: its checkbox
// controls the children (all / some / none), and each child
// controls its own block in the PDF. `default: true` marks
// the children a bare parent key stands for, so a caller
// that passes only "summary" still gets the report it used to.
//
// The keys here are also the order the sections print in.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const OVERVIEW_SECTIONS = [
  {
    key: "summary",
    label: "Employee Summary Statistics",
    children: [
      { key: "summary.cards", label: "Summary statistic cards", default: true },
      { key: "summary.permanent", label: "Plantilla Employee List" },
      { key: "summary.cos", label: "Contract of Service employee list" },
      { key: "summary.jo", label: "Job Order employee list" },
    ],
  },
  {
    key: "organizational",
    label: "Organizational Overview",
    children: [
      {
        key: "organizational.summary",
        label: "Unit counts and organizational units list",
        default: true,
      },
      {
        key: "organizational.breakdown",
        label: "Breakdown by Position Level",
        default: true,
      },
      {
        key: "organizational.distribution",
        label: "Distribution by Position Level",
        default: true,
      },
      {
        key: "organizational.plantilla",
        label: "Plantilla items list",
        default: true,
      },
    ],
  },
  {
    key: "status",
    label: "Employee Status",
    children: [
      { key: "status.chart", label: "Employee status chart", default: true },
      { key: "status.names", label: "Employee names by status" },
      { key: "status.permanent", label: "Permanent employee names" },
      { key: "status.cos", label: "COS employee names" },
      { key: "status.jo", label: "JO employee names" },
    ],
  },
  { key: "population", label: "Permanent Employee Population by Sex" },
  {
    key: "cosJo",
    label: "Contract of Service / Job Order Employees",
    children: [
      { key: "cosJo.population", label: "COS / JO population chart", default: true },
      { key: "cosJo.summary", label: "COS / JO summary", default: true },
      { key: "cosJo.cos", label: "COS employee details" },
      { key: "cosJo.jo", label: "JO employee details" },
      { key: "cosJo.names", label: "Employee name lists by type" },
    ],
  },
  {
    key: "vacancies",
    label: "Vacant Positions",
    children: [
      { key: "vacancies.total", label: "Total vacant positions statistic" },
      { key: "vacancies.titles", label: "Position titles" },
      { key: "vacancies.plantilla", label: "Plantilla / item numbers" },
      { key: "vacancies.salary", label: "Salary grades" },
      { key: "vacancies.office", label: "Office / place of assignment" },
    ],
  },
  {
    key: "promotions",
    label: "Recent Promotions",
    children: [
      { key: "promotions.total", label: "Promotion summary statistic" },
      { key: "promotions.names", label: "Employee names", default: true },
      { key: "promotions.positions", label: "Positions", default: true },
      { key: "promotions.dates", label: "Promotion dates", default: true },
    ],
  },
  { key: "birthdays", label: "Birthday Celebrants" },
  { key: "retirement", label: "Retirement Monitoring" },
];

const optionKeys = (section) =>
  section.children ? section.children.map((child) => child.key) : [section.key];

// Every key in the tree, in print order — Select All writes these.
export const OVERVIEW_SECTION_KEYS = OVERVIEW_SECTIONS.flatMap(optionKeys);

// The modal's opening state, and what Select All writes: every category and
// every nested detail, so a new export starts as the complete report and
// every parent checkbox is fully checked.
export const DEFAULT_OVERVIEW_SECTIONS = [...OVERVIEW_SECTION_KEYS];

// A selection list in the tree's own order, without duplicates.
const orderSelection = (selected = []) =>
  OVERVIEW_SECTION_KEYS.filter((key) => selected.includes(key));

// all / some / none — what the section's own checkbox shows.
export function sectionSelectionState(section, selected = []) {
  const keys = optionKeys(section);
  const picked = keys.filter((key) => selected.includes(key)).length;

  if (picked === 0) return "none";
  return picked === keys.length ? "all" : "some";
}

// A parent checkbox selects every child, or clears them when all are on.
export function toggleSectionSelection(section, selected = []) {
  const keys = optionKeys(section);

  if (sectionSelectionState(section, selected) === "all") {
    return orderSelection(selected.filter((key) => !keys.includes(key)));
  }

  return orderSelection([...selected, ...keys]);
}

// One nested checkbox — or a plain section's own key.
export function toggleOptionSelection(key, selected = []) {
  const next = selected.includes(key)
    ? selected.filter((item) => item !== key)
    : [...selected, key];

  return orderSelection(next);
}

// The keys whose blocks actually print. A bare parent key stands for the
// children the full report prints, so `["summary"]` still means what it
// meant before this report had nested options.
function resolveSelection(sections) {
  const selectedKeys = new Set(
    sections === null ? DEFAULT_OVERVIEW_SECTIONS : sections,
  );
  const print = new Set();

  for (const section of OVERVIEW_SECTIONS) {
    if (!section.children) {
      if (selectedKeys.has(section.key)) print.add(section.key);
      continue;
    }

    for (const child of section.children) {
      if (selectedKeys.has(child.key)) print.add(child.key);
    }

    if (selectedKeys.has(section.key)) {
      for (const child of section.children) {
        if (child.default) print.add(child.key);
      }
    }
  }

  return print;
}

// Category colours, the same ones the dashboard's legend dots use.
export const OVERVIEW_STATUS_COLORS = {
  Unspecified: "#ef4444",
  "Job Order": "#16a34a",
  Permanent: "#2563eb",
  Casual: "#ef4444",
  Temporary: "#eab308",
  "Contract of Service": "#7c3aed",
};

export const OVERVIEW_GENDER_COLORS = {
  Male: "#2563eb",
  Female: "#ef4444",
};

export const getStatusColor = (label) =>
  OVERVIEW_STATUS_COLORS[label] || "#6b7280";

export const getGenderColor = (label) =>
  OVERVIEW_GENDER_COLORS[label] || "#6b7280";

// Summary card accents — the dashboard's blue / green / orange / purple.
const CARD_COLORS = {
  blue: "#2563eb",
  green: "#16a34a",
  orange: "#f59e0b",
  purple: "#7c3aed",
};

// The category labels the report groups employees under. These are the
// application's own strings: an official's employment status, and a
// contract worker's engagement type — the two are never interchanged.
const PERMANENT = "Permanent";
const CONTRACT_OF_SERVICE = "Contract of Service";
const JOB_ORDER = "Job Order";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const share = (value, total) => (total > 0 ? (Number(value) / total) * 100 : 0);

const count = (value) => Number(value) || 0;

const stampDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

const generatedLabel = (now) =>
  now.toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const retirementCategoryLabel = (category) =>
  category === "Mandatory" ? "Mandatory (65)" : "Optional (60–64)";

// Plantilla code, e.g. OSEC-DOTrB-123-456-2024. The dashboard's vacancy
// list and search use the very same format.
export const vacancyCode = (position) =>
  `${position.office_code || "OSEC-DOTrB"}-${position.position_code}-${position.item_number}-${position.plantilla_year}`;

// The promotion summary's columns. Only fields the dashboard API already
// returns: a promotion's own designation (the new one) and its date.
const PROMOTION_COLUMNS = [
  {
    key: "promotions.names",
    header: "Employee",
    weight: 38,
    value: (promotion) => promotion.name || "—",
  },
  {
    key: "promotions.positions",
    header: "Position",
    weight: 42,
    value: (promotion) => promotion.position || "—",
  },
  {
    key: "promotions.dates",
    header: "Date",
    weight: 20,
    value: (promotion) => promotion.date || "—",
  },
];

// The vacancy table's columns — each nested option adds one.
const VACANCY_COLUMNS = [
  {
    key: "vacancies.titles",
    header: "Position Title",
    weight: 34,
    value: (position) => position.position_title || "—",
  },
  {
    key: "vacancies.plantilla",
    header: "Plantilla Item Number",
    weight: 30,
    value: (position) => vacancyCode(position),
  },
  {
    key: "vacancies.salary",
    header: "Salary Grade",
    weight: 14,
    value: (position) => position.salary_grade_value ?? "—",
  },
  {
    key: "vacancies.office",
    header: "Office / Place of Assignment",
    weight: 26,
    // The plantilla's own place_assignment row ("LTO ABRA DISTRICT OFFICE",
    // "REGIONAL OFFICE", ...) — the place the item belongs to. The operating
    // unit is a different thing entirely ("Land Transportation Office",
    // "General Administrative Support Services") and is never substituted
    // when the plantilla carries no place.
    value: (position) => position.plantilla_place_name || "—",
  },
];

// The level label the plantilla table on screen shows for an item.
const positionLevelName = (item) =>
  POSITION_LEVELS.find((level) => level.code === item.levelCode)?.name ||
  item.levelName ||
  item.levelCode ||
  "—";

const employeeName = (employee) =>
  employee.full_name ||
  formatEmployeeName(employee) ||
  "—";

const contractType = (employee) =>
  String(employee.employment_status_name || "").trim() || "Unspecified";

// Place of assignment — the same field the Employee Profile and the Plantilla
// Employees list read: the employee's own place record, falling back to the
// place its plantilla item carries. The operating unit is a different thing
// and never stands in for it; a record without a place prints the system's
// missing-value label.
const placeOfAssignment = (employee) => {
  const value =
    employee.place_name ||
    employee.plantilla_place_name ||
    employee.placeOfAssignment ||
    employee.place_of_assignment;

  return String(value ?? "").trim() || "Not Specified";
};

// The people the report can list. Officials carry their employment status
// and plantilla item; contract personnel carry their engagement type and
// dates. The two sources are disjoint: a person is one or the other.
function overviewRoster(state) {
  const official = (state.officialEmployees || []).map((employee) => ({
    employeeId: employee.employee_id,
    employmentType: "Official",
    name: employeeName(employee),
    position: employee.position_title || "—",
    place: placeOfAssignment(employee),
    itemNo: employee.plantilla_item_no || "—",
    salaryGrade: employee.salary_grade ?? "—",
    category:
      String(employee.employment_status_name || "").trim() || "Unspecified",
    engaged: null,
    separated: null,
  }));

  const contract = (state.contractEmployees || []).map((employee) => ({
    employeeId: employee.employee_id,
    employmentType: "Contract",
    name: employeeName(employee),
    position: employee.position || "—",
    place: placeOfAssignment(employee),
    itemNo: "—",
    category: contractType(employee),
    engaged: employee.engagement_date || null,
    separated: employee.separation_date || null,
  }));

  return { official, contract };
}

// One row per employee, however many rows the source holds for them.
const uniqueRows = (rows) => {
  const seen = new Set();
  return rows.filter((row) => {
    const key = row.employeeId ?? row.id ?? row.name;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// The categories in the order the status chart shows them, with any
// category the roster holds that the chart lacks appended after.
function categoryOrder(employeeStatus, roster) {
  const seen = new Set();
  const labels = [];

  for (const item of employeeStatus) {
    const label = item?.label;
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }

  // Categories the chart does not carry (an official without a status, a
  // contract type the chart has not seen yet) follow, with "Unspecified"
  // kept last — it is the fallback, not a category of its own.
  const extras = [];

  for (const row of roster) {
    if (!seen.has(row.category)) {
      seen.add(row.category);
      extras.push(row.category);
    }
  }

  extras.sort((a, b) => (a === "Unspecified" ? 1 : 0) - (b === "Unspecified" ? 1 : 0));

  return [...labels, ...extras];
}

const rowsForCategory = (roster, category) => roster.filter((row) => row.category === category);

const rosterRows = (roster, columns) =>
  uniqueRows(roster).map((row) => columns.map((column) => column(row)));

/**
 * The report's content: a headline block and the ordered sections.
 *
 * `state` is the dashboard's own state:
 *   { statistics, employeeStatus, gender, cosJoRows, periodLabel,
 *     organizational: { unit, summary, units }, levelUnitCode,
 *     recentPromotions,
 *     allBirthdays, birthdayExportMonth,
 *     retirement: { rows, tabLabel, search },
 *     officialEmployees, contractEmployees, vacantPositions }
 *
 * `sections` is the keys of the sections to print (see OVERVIEW_SECTIONS);
 * omit it for the full report. The headline always stays — the report's
 * header, generated date and letterhead do not depend on the selection.
 */
export function buildOverviewReport(
  state = {},
  { now = new Date(), sections = null } = {},
) {
  const statistics = state.statistics || {};
  const employeeStatus = state.employeeStatus || [];
  const gender = state.gender || [];
  const cosJoRows = state.cosJoRows || [];
  const recentPromotions = state.recentPromotions || [];
  const allBirthdays = state.allBirthdays || [];
  // null = the dashboard period (current month plus the next), "all" =
  // January through December, a number = that month plus the one after it.
  const birthdayExportMonth =
    state.birthdayExportMonth === "all" ||
    typeof state.birthdayExportMonth === "number"
      ? state.birthdayExportMonth
      : null;
  const retirement = state.retirement || {};
  const retirementRows = retirement.rows || [];
  const vacancies = state.vacantPositions || [];
  const org = state.organizational || null;
  // The export dialog's unit picker is the single source for the whole
  // Organizational Overview: stats, unit list, breakdown and distribution.
  const selectedCode = String(state.levelUnitCode || "ALL").trim();
  const unit =
    (org?.units || []).find((item) => String(item.code) === selectedCode) ||
    (org?.units || []).find((item) => item.isAll) ||
    org?.unit ||
    null;
  const unitSummary = unit?.summary || org?.summary || null;
  const unitLabel = unit
    ? unit.listName || unit.name || unit.code
    : org?.unit?.name || "Selected unit";
  const listedUnits = unit?.isAll ? org.units || [] : unit ? [unit] : [];
  const plantillaItems = unit?.items || [];
  // The same occupied-plus-vacant distribution drives the dashboard donut and
  // this report, so the chart, legend and breakdown can never disagree.
  const distribution = positionLevelDistribution(unitSummary);
  const vacantTotal = distribution.at(-1)?.value ?? 0;
  const centerTotal = count(unitSummary?.recordCount ?? unit?.totalPlantillaItems);
  const currentMonth = now.getMonth();

  const monthOf = (birthday) =>
    typeof birthday?.month === "number"
      ? birthday.month
      : MONTHS.indexOf(String(birthday?.date || "").split(" ")[0]);
  const statusTotal = employeeStatus.reduce(
    (sum, item) => sum + count(item.count),
    0,
  );
  const genderTotal = gender.reduce((sum, item) => sum + count(item.count), 0);
  const combinedPopulation = cosJoRows.reduce(
    (sum, row) => sum + count(row.count),
    0,
  );
  const cosTotal = cosJoRows
    .filter((row) => String(row.label).startsWith("COS "))
    .reduce((sum, row) => sum + count(row.count), 0);
  const joTotal = cosJoRows
    .filter((row) => String(row.label).startsWith("JO "))
    .reduce((sum, row) => sum + count(row.count), 0);

  // The printable keys decide both which blocks print and which columns
  // each detail table carries.
  const print = resolveSelection(sections);

  const { official, contract } = overviewRoster(state);
  const roster = [...official, ...contract];

  const categories = categoryOrder(employeeStatus, roster);
  const officialPermanent = official.filter(
    (row) => row.category === PERMANENT,
  );
  const contractCos = contract.filter(
    (row) => row.category === CONTRACT_OF_SERVICE,
  );
  const contractJo = contract.filter((row) => row.category === JOB_ORDER);

  const promotionColumns = PROMOTION_COLUMNS.filter((column) =>
    print.has(column.key),
  );
  const vacancyColumns = VACANCY_COLUMNS.filter((column) =>
    print.has(column.key),
  );

  const blocks = [
    // The headline — the letterhead above it already carries the agency.
    {
      kind: "title",
      text: "HUMAN RESOURCE DASHBOARD",
      note: `Generated: ${generatedLabel(now)}`,
    },

    // A. The figures the dashboard opens with.
    {
      when: ["summary.cards"],
      kind: "stats",
      items: [
        {
          label: "Total Official Employees",
          value: count(statistics.totalEmployees),
          color: CARD_COLORS.blue,
        },
        {
          label: "Plantilla Employees",
          value: count(statistics.officialCount),
          color: CARD_COLORS.green,
        },
        {
          label: "Contract of Service/Job Order Employees",
          value: count(statistics.contractCount),
          color: CARD_COLORS.orange,
        },
        {
          label: "Vacant Plantilla Positions",
          value: count(statistics.vacantPlantilla),
          color: CARD_COLORS.orange,
        },
        {
          label: "Promotions This Year",
          value: count(statistics.promotions),
          color: CARD_COLORS.purple,
        },
      ],
    },
    {
      when: ["summary.permanent"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Plantilla Employees",
      note: `${uniqueRows(official).length} employees`,
      cellSize: 7,
      // Every official record the dashboard export loaded, with the fields
      // the Plantilla Employee list already carries — not a category sample.
      headers: [
        "#",
        "Employee Name",
        "Plantilla Item No.",
        "Position Title",
        "Salary Grade",
        "Place of Assignment",
        "Status",
      ],
      colWeights: [4, 18, 18, 20, 7, 22, 11],
      rows: uniqueRows(official).map((row, index) => [
        String(index + 1),
        row.name,
        row.itemNo,
        row.position,
        row.salaryGrade,
        row.place,
        row.category,
      ]),
      emptyText: "No plantilla employees.",
    },
    {
      when: ["summary.cos"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Contract of Service Employees",
      note: `${uniqueRows(contractCos).length} employees`,
      headers: ["#", "Employee", "Position"],
      colWeights: [4, 40, 56],
      rows: uniqueRows(contractCos).map((row, index) => [
        String(index + 1),
        row.name,
        row.position,
      ]),
      emptyText: "No Contract of Service employees.",
    },
    {
      when: ["summary.jo"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Job Order Employees",
      note: `${uniqueRows(contractJo).length} employees`,
      headers: ["#", "Employee", "Position"],
      colWeights: [4, 40, 56],
      rows: uniqueRows(contractJo).map((row, index) => [
        String(index + 1),
        row.name,
        row.position,
      ]),
      emptyText: "No Job Order employees.",
    },

    // A2. Organizational Overview — every block follows the dialog's single
    // unit picker. The numbers are the module's own stored summaries. Each
    // part is its own checklist choice under Organizational Overview.
    ...(unit
      ? [
          {
            when: ["organizational.summary"],
            kind: "fields",
            title: "Organizational Overview",
            fields: [
              { label: "Organizational Unit", value: unit.name || "—" },
              { label: "Unit Code", value: unit.code || "—" },
            ],
          },
          {
            when: ["organizational.summary"],
            kind: "stats",
            title: "Plantilla Item Counts",
            items: [
              {
                label: "Total Plantilla Items",
                value: count(unit.totalPlantillaItems),
                color: CARD_COLORS.blue,
              },
              {
                label: "Occupied",
                value: count(unitSummary.occupied),
                color: CARD_COLORS.green,
              },
              {
                label: "Vacant",
                value: vacantTotal,
                color: CARD_COLORS.orange,
              },
            ],
          },
          {
            when: ["organizational.summary"],
            kind: "table",
            band: true,
            bordered: true,
            title: "Organizational Units List",
            note: `${listedUnits.length} organizational unit${listedUnits.length === 1 ? "" : "s"}`,
            // ALL prints the whole dataset; an individual unit prints just
            // itself. Never mix units from different selections.
            headers: [
              "Organizational Unit Code",
              "Organizational Unit Name",
              "Plantilla Items",
            ],
            colWeights: [18, 62, 20],
            rows: listedUnits.map((entry) => [
              entry.code || "—",
              entry.listName || entry.name || "—",
              count(entry.totalPlantillaItems),
            ]),
            emptyText: "No organizational units.",
          },
          {
            when: ["organizational.breakdown"],
            kind: "table",
            band: true,
            bordered: true,
            title: "Breakdown by Position Level",
            note: `${unitLabel} · ${count(unitSummary.recordCount)} plantilla items`,
            headers: ["Code", "Position Level", "Total", "Occupied", "Vacant"],
            colWeights: [10, 40, 17, 17, 16],
            rows: [
              ...(unitSummary.levels || []).map((level) => [
                level.code || "—",
                level.name || "—",
                count(level.total),
                count(level.occupied),
                count(level.vacant),
              ]),
              [
                "",
                "TOTAL",
                count(unitSummary.recordCount),
                count(unitSummary.occupied),
                vacantTotal,
              ],
            ],
            emptyText: "No position levels recorded.",
          },
          {
            when: ["organizational.distribution"],
            kind: "doughnut",
            title: "Distribution by Position Level",
            totalLabel: "Total",
            // Occupied positions by level plus one combined Vacant segment;
            // the centre stays the full plantilla count (150 for ALL).
            totalValue: centerTotal,
            emptyText: "No records",
            slices: distribution.map((category) => ({
              label: category.name,
              value: category.value,
              color: category.color,
              percent: category.percent,
            })),
          },
          {
            when: ["organizational.plantilla"],
            kind: "table",
            band: true,
            bordered: true,
            title: unit.isAll
              ? "Plantilla Items (All Organizational Units)"
              : `Plantilla Items (${unit.code || "—"})`,
            note: `${plantillaItems.length} of ${count(unit.totalPlantillaItems)} plantilla items`,
            headers: [
              "#",
              "Plantilla Employee Name",
              "Plantilla Item Number",
              "Plantilla Position Title",
              "Position Level",
              "Status",
            ],
            colWeights: [5, 22, 23, 24, 16, 10],
            rows: plantillaItems.map((item, index) => [
              String(index + 1),
              item.personnelName || (item.status === "Vacant" ? "Vacant" : "—"),
              item.itemNumber || "—",
              item.positionTitle || "—",
              positionLevelName(item),
              item.status || "—",
            ]),
            emptyText: "No plantilla items.",
          },
        ]
      : [
          {
            when: [
              "organizational.summary",
              "organizational.breakdown",
              "organizational.distribution",
              "organizational.plantilla",
            ],
            kind: "fields",
            title: "Organizational Overview",
            fields: [
              {
                label: "Data",
                value: "No organizational unit data available.",
              },
            ],
          },
        ]),

    // B. Employee status.
    {
      when: ["status.chart"],
      kind: "doughnut",
      title: "Employee Status",
      totalLabel: "Total Employees",
      emptyText: "No records",
      slices: employeeStatus.map((item) => ({
        label: item.label,
        value: count(item.count),
        color: getStatusColor(item.label),
        percent: share(item.count, statusTotal),
      })),
    },
    {
      when: ["status.names"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Employee Names by Status",
      note: `${uniqueRows(roster).length} employees`,
      headers: ["Status", "Employee"],
      colWeights: [28, 72],
      rows: categories.flatMap((category) =>
        rosterRows(rowsForCategory(roster, category), [
          () => category,
          (row) => row.name,
        ]),
      ),
      emptyText: "No employee records.",
    },
    {
      when: ["status.permanent"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Permanent Employees",
      note: `${uniqueRows(officialPermanent).length} employees`,
      headers: ["Employee", "Position"],
      colWeights: [40, 60],
      rows: rosterRows(officialPermanent, [
        (row) => row.name,
        (row) => row.position,
      ]),
      emptyText: "No permanent employees.",
    },
    {
      when: ["status.cos"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Contract of Service Employees",
      note: `${uniqueRows(contractCos).length} employees`,
      headers: ["Employee", "Position"],
      colWeights: [40, 60],
      rows: rosterRows(contractCos, [
        (row) => row.name,
        (row) => row.position,
      ]),
      emptyText: "No Contract of Service employees.",
    },
    {
      when: ["status.jo"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Job Order Employees",
      note: `${uniqueRows(contractJo).length} employees`,
      headers: ["Employee", "Position"],
      colWeights: [40, 60],
      rows: rosterRows(contractJo, [(row) => row.name, (row) => row.position]),
      emptyText: "No Job Order employees.",
    },

    // C. Employee population by sex.
    {
      when: ["population"],
      kind: "doughnut",
      title: "Permanent Employee Population",
      totalLabel: "Total Employees",
      emptyText: "No records",
      slices: gender.map((item) => ({
        label: item.label,
        value: count(item.count),
        color: getGenderColor(item.label),
        percent: share(item.count, genderTotal),
      })),
    },

    // D. Contract of Service / Job Order population and its people.
    {
      when: ["cosJo.population"],
      kind: "doughnut",
      title: "Contract of Service / Job Order Population",
      totalLabel: "Combined",
      emptyText: "No records",
      slices: cosJoRows.map((row) => ({
        label: row.label,
        value: count(row.count),
        color: row.color,
        // Each category shares against its own population, as on screen.
        percent: share(row.count, row.pctBase),
      })),
    },
    {
      when: ["cosJo.summary"],
      kind: "stats",
      title: "Contract of Service / Job Order Summary",
      items: [
        {
          label: "Combined Total Population",
          value: combinedPopulation,
          color: CARD_COLORS.blue,
        },
        {
          label: "Total COS Population",
          value: cosTotal,
          color: CARD_COLORS.purple,
        },
        {
          label: "Total JO Population",
          value: joTotal,
          color: CARD_COLORS.green,
        },
      ],
    },
    {
      when: ["cosJo.cos"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Contract of Service Employees",
      note: `${uniqueRows(contractCos).length} employees`,
      headers: ["Employee", "Position", "Date Hired", "Separation Date"],
      colWeights: [30, 32, 20, 18],
      rows: rosterRows(contractCos, [
        (row) => row.name,
        (row) => row.position,
        (row) => (row.engaged ? formatDisplayDate(row.engaged) : "—"),
        (row) => (row.separated ? formatDisplayDate(row.separated) : "—"),
      ]),
      emptyText: "No Contract of Service employees.",
    },
    {
      when: ["cosJo.jo"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Job Order Employees",
      note: `${uniqueRows(contractJo).length} employees`,
      headers: ["Employee", "Position", "Date Hired", "Separation Date"],
      colWeights: [30, 32, 20, 18],
      rows: rosterRows(contractJo, [
        (row) => row.name,
        (row) => row.position,
        (row) => (row.engaged ? formatDisplayDate(row.engaged) : "—"),
        (row) => (row.separated ? formatDisplayDate(row.separated) : "—"),
      ]),
      emptyText: "No Job Order employees.",
    },
    {
      when: ["cosJo.names"],
      kind: "table",
      band: true,
      bordered: true,
      title: "COS / JO Employee Names",
      headers: ["Type", "Employee"],
      colWeights: [28, 72],
      rows: uniqueRows([...contractCos, ...contractJo]).map((row) => [
        row.category,
        row.name,
      ]),
      emptyText: "No contract employees.",
    },

    // E. Vacant positions — the plantilla items nobody holds.
    {
      when: ["vacancies.total"],
      kind: "stats",
      title: "Vacant Positions",
      items: [
        {
          label: "Total Vacant Positions",
          value: count(statistics.vacantPlantilla),
          color: CARD_COLORS.orange,
        },
      ],
    },
    {
      when: VACANCY_COLUMNS.map((column) => column.key),
      kind: "table",
      band: true,
      bordered: true,
      title: "Vacant Positions",
      note: `${vacancies.length} plantilla items`,
      headers: vacancyColumns.map((column) => column.header),
      colWeights: vacancyColumns.map((column) => column.weight),
      rows: vacancies.map((position) =>
        vacancyColumns.map((column) => column.value(position)),
      ),
      emptyText: "No vacant positions.",
    },

    // F. Recent promotions.
    {
      when: ["promotions.total"],
      kind: "stats",
      title: "Promotion Summary",
      items: [
        {
          label: "Promotions This Year",
          value: count(statistics.promotions),
          color: CARD_COLORS.purple,
        },
      ],
    },
    {
      when: PROMOTION_COLUMNS.map((column) => column.key),
      kind: "table",
      band: true,
      title: "Recent Promotions",
      headers: promotionColumns.map((column) => column.header),
      colWeights: promotionColumns.map((column) => column.weight),
      rows: recentPromotions.map((promotion) =>
        promotionColumns.map((column) => column.value(promotion)),
      ),
      emptyText: "No recent promotions.",
    },

    // G. Birthdays — the monthly sections the export dialog's "Birthday
    // month" picker chooses: the dashboard period (current month plus the
    // next), all twelve months in calendar order, or a chosen month alone.
    // Every mode draws from the same list and the same day-ascending sort,
    // so the preview and the download cannot differ.
    ...(() => {
      const months =
        birthdayExportMonth === "all"
          ? MONTHS.map((_, index) => index)
          : birthdayExportMonth === null
            ? [currentMonth, (currentMonth + 1) % 12]
            : [birthdayExportMonth];

      const dayOf = (birthday) =>
        Number(String(birthday.date || "").split(" ")[1]) || 0;

      const rowsForMonth = (month) =>
        uniqueRows(
          allBirthdays.filter((birthday) => monthOf(birthday) === month),
        )
          .sort(
            (a, b) =>
              dayOf(a) - dayOf(b) ||
              String(a.name || "").localeCompare(String(b.name || "")),
          )
          .map((birthday) => [
            birthday.date || "—",
            birthday.name || "—",
            birthday.placeOfAssignment || "Not Specified",
          ]);

      const monthBlocks = months.map((month) => {
        return {
          when: ["birthdays"],
          kind: "table",
          bordered: true,
          title: `${MONTHS[month]} Birthdays`,
          headers: ["Date", "Employee Name", "Place of Assignment"],
          colWeights: [20, 34, 46],
          rows: rowsForMonth(month),
          emptyText: "No birthdays in this month.",
        };
      });

      const birthdayBlocks = [];
      for (let i = 0; i < months.length; i++) {
        // Mark the current month's section with a plain-text heading.
        if (months[i] === currentMonth) {
          birthdayBlocks.push({
            kind: "heading",
            text: "Current Month",
            section: true,
            when: ["birthdays"],
          });
        }
        birthdayBlocks.push(monthBlocks[i]);
      }

      return birthdayBlocks;
    })(),

    // H. Retirement monitoring — the list currently on screen.
    {
      when: ["retirement"],
      kind: "table",
      band: true,
      bordered: true,
      title: "Retirement Monitoring",
      note: [
        `Category: ${retirement.tabLabel || "All"}`,
        retirement.year ? `Year: ${retirement.year}` : null,
        retirement.search ? `Search: “${retirement.search}”` : null,
        `${retirementRows.length} shown`,
      ]
        .filter(Boolean)
        .join("  Â·  "),
      headers: ["Employee", "Age", "Date of Birth", "Category", "Milestone"],
      colWeights: [32, 8, 20, 16, 24],
      rows: retirementRows.map((row) => [
        row.fullName || "—",
        String(row.age ?? "—"),
        row.dobLabel || "—",
        retirementCategoryLabel(row.category),
        `${row.milestoneReached ? "Reached 65 on" : "Turns 65 on"} ${formatLongDate(
          row.milestone,
        )}`,
      ]),
      emptyText: "No employees match.",
    },
  ];

  return {
    title: "HUMAN RESOURCE DASHBOARD",
    blocks: blocks
      .filter((block) => !block.when || block.when.some((key) => print.has(key)))
      .map((block) => {
        // `when` is only there to be filtered on — the renderer takes the
        // block's own shape.
        const copy = { ...block };
        delete copy.when;
        return copy;
      }),
  };
}

export function overviewFileName(now = new Date()) {
  return `human-resource-overview-${stampDate(now)}.pdf`;
}

/**
 * Builds the report on the official letterhead (A4 portrait) and, unless
 * `save` is false, downloads it. Pass `save: false` for the preview Blob;
 * `templateBytes` skips the template download (the tests pass the file).
 */
export async function exportOverviewPDF(
  state,
  { save = true, now = new Date(), templateBytes = null, sections = null } = {},
) {
  const report = buildOverviewReport(state, { now, sections });

  return exportTemplatePDF({
    blocks: report.blocks,
    fileName: overviewFileName(now),
    title: report.title,
    subject: "Human Resource Dashboard",
    save,
    templateBytes,
  });
}
