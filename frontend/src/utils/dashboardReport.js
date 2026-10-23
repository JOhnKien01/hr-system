import { exportTemplatePDF } from "./exportTemplatePDF.js";
import { formatLongDate } from "./retirement.js";

// =========================================================
// HUMAN RESOURCE OVERVIEW — PDF REPORT
//
// The dashboard's own numbers, laid out on the official
// letterhead (public/templates/Export-template.pdf — A4
// portrait): the summary figures, the population rings,
// recent promotions, the birthday list and the retirement
// monitoring list.
//
// Everything here is computed from the state the dashboard
// already holds (no new API calls, no hardcoded figures), so
// the report and the screen can never disagree.
// `buildOverviewReport` is pure and returns the blocks the
// letterhead renderer draws — which is what the tests check.
// =========================================================

// Category colours, the same ones the dashboard's legend dots use.
export const OVERVIEW_STATUS_COLORS = {
  Unspecified: "#2563eb",
  "Job Order": "#16a34a",
  Permanent: "#ea580c",
  Casual: "#ef4444",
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

/**
 * The report's content: a headline block and the ordered sections.
 *
 * `state` is the dashboard's own state:
 *   { statistics, employeeStatus, gender, cosJoRows, recentPromotions,
 *     upcomingBirthdays, retirement: { rows, tabLabel, search } }
 */
export function buildOverviewReport(state = {}, { now = new Date() } = {}) {
  const statistics = state.statistics || {};
  const employeeStatus = state.employeeStatus || [];
  const gender = state.gender || [];
  const cosJoRows = state.cosJoRows || [];
  const recentPromotions = state.recentPromotions || [];
  const upcomingBirthdays = state.upcomingBirthdays || [];
  const retirement = state.retirement || {};
  const retirementRows = retirement.rows || [];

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

  const blocks = [
    // The headline — the letterhead above it already carries the agency.
    {
      kind: "title",
      text: "HUMAN RESOURCE OVERVIEW",
      note: `Generated: ${generatedLabel(now)}`,
    },

    // A. The figures the dashboard opens with.
    {
      kind: "stats",
      items: [
        {
          label: "Total Employees",
          value: count(statistics.totalEmployees),
          color: CARD_COLORS.blue,
        },
        {
          label: "Employees",
          value: count(statistics.officialCount),
          color: CARD_COLORS.green,
        },
        {
          label: "Contract of Service / Job Order Employees",
          value: count(statistics.contractCount),
          color: CARD_COLORS.orange,
        },
        {
          label: "Vacant Positions",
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

    // B. Employee status.
    {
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

    // C. Recent promotions.
    {
      kind: "table",
      band: true,
      title: "Recent Promotions",
      headers: ["Employee", "Position", "Date"],
      colWeights: [38, 42, 20],
      rows: recentPromotions.map((promotion) => [
        promotion.name || "—",
        promotion.position || "—",
        promotion.date || "—",
      ]),
      emptyText: "No recent promotions.",
    },

    // D. Upcoming birthdays — the month the card opens on.
    {
      kind: "table",
      band: true,
      title: "Upcoming Birthdays",
      note: `${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
      headers: ["Employee", "Position", "Date"],
      colWeights: [38, 42, 20],
      rows: upcomingBirthdays.map((birthday) => [
        birthday.name || "—",
        birthday.position || "—",
        birthday.date || "—",
      ]),
      emptyText: "No upcoming birthdays.",
    },

    // E. Employee population by sex.
    {
      kind: "doughnut",
      title: "Employee Population",
      totalLabel: "Total Employees",
      emptyText: "No records",
      slices: gender.map((item) => ({
        label: item.label,
        value: count(item.count),
        color: getGenderColor(item.label),
        percent: share(item.count, genderTotal),
      })),
    },

    // F. Contract of Service / Job Order population.
    {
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

    // G. Retirement monitoring — the list currently on screen.
    {
      kind: "table",
      band: true,
      title: "Retirement Monitoring",
      note: [
        `Category: ${retirement.tabLabel || "All"}`,
        retirement.search ? `Search: “${retirement.search}”` : null,
        `${retirementRows.length} shown`,
      ]
        .filter(Boolean)
        .join("  ·  "),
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

  return { title: "HUMAN RESOURCE OVERVIEW", blocks };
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
  { save = true, now = new Date(), templateBytes = null } = {},
) {
  const report = buildOverviewReport(state, { now });

  return exportTemplatePDF({
    blocks: report.blocks,
    fileName: overviewFileName(now),
    title: report.title,
    subject: "Human Resource Overview",
    save,
    templateBytes,
  });
}
