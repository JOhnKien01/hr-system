import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRegisterRefresh } from "../contexts/RefreshContext";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import BirthdayCalendar from "../components/BirthdayCalendar";
import RetirementMonitoringCard from "../components/RetirementMonitoringCard";
import OrganizationalUnitDashboard from "../components/organizational-unit/OrganizationalUnitDashboard";
import LoadStateMessage from "../components/LoadStateMessage";
import EmptyState from "../components/EmptyState";
import { useAutoRefresh } from "../utils/useAutoRefresh";

import {
  Briefcase,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  Clock,
  FileDown,
  Search,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from "lucide-react";

// Builds display initials from first + last name ("Juan Dela Cruz" -> "JD").
// Falls back to the full name (first + last token) when the split fields are
// missing, so the avatar never degrades to "?" for a personnel with a name.
const getInitials = (firstName, lastName, fullName) => {
  const first = (firstName || "").trim();
  const last = (lastName || "").trim();
  if (first || last) return `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const head = parts[0][0];
  const tail = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] || "";
  return `${head}${tail}`.toUpperCase();
};

import "../utils/chartSetup";

import { Doughnut } from "react-chartjs-2";

import {
  getAllEmployees,
  getAllOfficialEmployeesForExport,
  getDashboardStats,
  getDropdownOptions,
  getRecentPromotions,
} from "../api/employeeApi";

import { getContractEmployees } from "../api/contractApi";

import { buildRetirementRows } from "../utils/retirement";
import { formatPercent } from "../utils/organizationalUnits";
import {
  DEFAULT_OVERVIEW_SECTIONS,
  OVERVIEW_SECTIONS,
  exportOverviewPDF,
  getGenderColor,
  getStatusColor,
  // The plantilla code on each vacancy row, e.g. OSEC-DOTrB-123-456-2024.
  // The vacancy list, its search and the exported report share it.
  vacancyCode,
} from "../utils/dashboardReport";
import ExportPreviewModal from "../components/ExportPreviewModal";

import "../styles/pages/Dashboard.css";

// Month names — BirthdayCalendar parses this exact format ("October 15").
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const PROMOTION_PERIOD_LABELS = {
  month: "This Month",
  year: "This Year",
  all: "All Time",
};

// The dashboard's sections. The header and the statistics grid stay fixed
// above these; only the selected section is mounted below the tab bar.
const DASHBOARD_TABS = [
  { key: "organizational", label: "Organizational Overview", icon: Building2 },
  // Employee Analytics is the merged Employee Overview + Population
  // Analytics tab: official status and promotions, then plantilla and
  // COS/JO populations.
  { key: "analytics", label: "Employee Analytics", icon: ChartNoAxesCombined },
  { key: "birthdays", label: "Birthdays", icon: CalendarDays },
  { key: "retirement", label: "Retirement Monitoring", icon: Clock },
];

// Parses a personnel DOB ("YYYY-MM-DD...") into a birthday card
// { id, name, position, month, day }. Feb 29 clamps to the month's length
// (leap-year birthdays celebrate on Feb 28 in non-leap years), mirroring the
// SQL that used to ask for LEAST/Day-of-last-day. Returns null without a
// usable DOB or id.
const toBirthday = (person) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(person.date_of_birth || "").slice(0, 10));
  if (!match || person.employee_id == null) return null;
  const daysInMonth = new Date(Number(match[1]), Number(match[2]), 0).getDate();
  return {
    id: person.employee_id,
    name: person.full_name || `${person.first_name || ""} ${person.last_name || ""}`.trim(),
    // Place of Assignment (plantilla place / employee assignment), never the
    // position title or operating unit.
    placeOfAssignment:
      person.place_name ||
      person.placeOfAssignment ||
      person.place_of_assignment ||
      person.plantilla_place_name ||
      (["Job Order", "Contract of Service"].includes(person.employment_status_name)
        ? person.employment_status_name
        : null),
    month: Number(match[2]) - 1,
    day: Math.min(Number(match[3]), daysInMonth),
  };
};

// Filters the roster to the birthdays of the selected period. Windows bound
// the NEXT occurrence (birthdays recur annually, so "all" and "year" differ
// at person level only for months that already passed this year), mirroring
// the promotions filter's SQL windows: month = today through the end of the
// current month, year = today through Dec 31 of this year, all = everyone.
const filterBirthdays = (people, period) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextYearStart = new Date(now.getFullYear() + 1, 0, 1);

  return people
    .map(toBirthday)
    .filter(Boolean)
    // A person holding both an official and a contract row lands on both
    // rosters — one birthday per person.
    .filter(((seenIds) => (birthday) =>
      seenIds.has(birthday.id) ? false : (seenIds.add(birthday.id), true))(new Set()))
    .map((birthday) => {
      const thisYear = new Date(now.getFullYear(), birthday.month, birthday.day);
      const next =
        thisYear >= today
          ? thisYear
          : new Date(now.getFullYear() + 1, birthday.month, birthday.day);
      return { ...birthday, next };
    })
    .filter(({ next }) =>
      period === "all"
        ? next >= today
        : next >= today && next < (period === "month" ? nextMonthStart : nextYearStart),
    )
    .sort(
      (a, b) =>
        a.next - b.next ||
        String(a.name).localeCompare(String(b.name)),
    )
    .map(({ id, name, position, month, day }) => ({
      id, name, position, sex: null, month,
      date: `${MONTH_NAMES[month]} ${day}`,
    }));
};

// Recent birthdays: employees whose birthday fell in the past 3 months.
const recentBirthdaysFrom = (people) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
  return people
    .map(toBirthday)
    .filter(Boolean)
    .filter(((seenIds) => (birthday) =>
      seenIds.has(birthday.id) ? false : (seenIds.add(birthday.id), true))(new Set()))
    .map((birthday) => {
      const thisYear = new Date(now.getFullYear(), birthday.month, birthday.day);
      const last =
        thisYear < today
          ? thisYear
          : new Date(now.getFullYear() - 1, birthday.month, birthday.day);
      return { ...birthday, last };
    })
    .filter(({ last }) => last >= threeMonthsAgo && last < today)
    .sort((a, b) => b.last - a.last || String(a.name).localeCompare(String(b.name)))
    .map(({ id, name, position, month, day }) => ({
      id, name, position, sex: null, month,
      date: `${MONTH_NAMES[month]} ${day}`,
    }));
};

export default function Dashboard() {
  const navigate = useNavigate();
  const recentPromotionsRef = useRef(null);
  // Which dashboard section is on screen. Organizational Overview is the
  // landing tab; the header, statistics and tab bar never change with it.
  const [activeTab, setActiveTab] = useState("organizational");
  // Set when the Promotions stat card is clicked from another tab; the
  // effect below brings the card into view once it has mounted.
  const pendingPromotionsFocus = useRef(false);
  const [activeDialog, setActiveDialog] = useState(null);
  const [vacantPositions, setVacantPositions] = useState([]);
  const [vacantPositionsLoading, setVacantPositionsLoading] = useState(false);
  const [vacantPositionsError, setVacantPositionsError] = useState(null);
  const [vacantSearch, setVacantSearch] = useState("");
  const [employeeDirectoryView, setEmployeeDirectoryView] = useState(null);
  const [employeeDirectorySearch, setEmployeeDirectorySearch] = useState("");
  const [employeeDirectoryLoading, setEmployeeDirectoryLoading] = useState(false);

  const [statistics, setStatistics] = useState({
    totalEmployees: 0,
    officialCount: 0,
    contractCount: 0,
    vacantPlantilla: 0,
    promotions: 0,
  });

  const [employeeStatus, setEmployeeStatus] = useState([]);
  const [gender, setGender] = useState([]);
  // Contract of Service / Job Order list — feeds the COS population graph.
  const [contractEmployees, setContractEmployees] = useState([]);
  const [upcomingBirthdays, setUpcomingBirthdays] = useState([]);
  const [allBirthdays, setAllBirthdays] = useState([]);
  const [recentBirthdays, setRecentBirthdays] = useState([]);
  const [recentPromotions, setRecentPromotions] = useState([]);
  const [retirementMonitoring, setRetirementMonitoring] = useState([]);

  const [birthdaysLoading, setBirthdaysLoading] = useState(false);
  const [birthdaysError, setBirthdaysError] = useState(null);

  // Export-only: when set (0-11), the report prints only that month's
  // birthdays instead of the dashboard's period-filtered list.
  const [birthdayExportMonth, setBirthdayExportMonth] = useState(null);

  // Recent-Promotions period filter. Server-side windows vs the real current
  // calendar, so a month/year rollover is picked up by the 30s auto-refresh
  // plus any period change — no cron or reload. "year" is the default view
  // because it matches the statistics card's "promotions" count.
  const [promotionPeriod, setPromotionPeriod] = useState("year");
  const [promotionsLoading, setPromotionsLoading] = useState(false);
  const [promotionsError, setPromotionsError] = useState(null);
  // Latest period a promotions load was started for: a slow response for an
  // abandoned period (user already switched) must not overwrite the list.
  const promotionsPeriodRef = useRef("year");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // The PDF report is generated from exactly what is on screen, so the
  // retirement card reports its active category, search and visible rows.
  const [retirementView, setRetirementView] = useState(null);
  // The organizational module reports its selected unit and visible plantilla
  // rows the same way the retirement card reports its active view.
  const [orgView, setOrgView] = useState(null);

  // The Export PDF button opens the report's preview; the download lives in
  // that dialog, which is also where the file is built.
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);

  // Which dashboard sections the exported report carries. Every option —
  // categories and their nested details — starts checked, so a new export is
  // the complete report; the dialog edits the list and both the preview and
  // the download follow it. Manual changes last until the dialog is reopened
  // for another export.
  const [exportSections, setExportSections] = useState(DEFAULT_OVERVIEW_SECTIONS);
  // The single Organizational Overview selector: ALL or a unit code.
  const [exportOrgLevelCode, setExportOrgLevelCode] = useState("ALL");

  // The employee directory's own first page. Never used by the report.
  const [officialEmployees, setOfficialEmployees] = useState([]);
  // The report's full official roster, fetched only by the export loader.
  const [exportOfficialEmployees, setExportOfficialEmployees] = useState([]);
  const [exportDetailsStatus, setExportDetailsStatus] = useState("idle");

  const handleRetirementView = useCallback((view) => setRetirementView(view), []);
  const handleOrgView = useCallback((view) => setOrgView(view), []);

  const selectTab = useCallback((key) => {
    setActiveTab(key);
    // These cards own the export's snapshots. Leaving their tabs unmounts
    // them, so drop the snapshots instead of exporting stale views.
    if (key !== "retirement") setRetirementView(null);
    if (key !== "organizational") setOrgView(null);
  }, []);

  // "Promotions This Year" lives on the Employee Analytics tab: switch to it,
  // then scroll to and focus the promotions card once it has rendered.
  const focusRecentPromotions = () => {
    const node = recentPromotionsRef.current;
    if (!node) {
      pendingPromotionsFocus.current = true;
      selectTab("analytics");
      return;
    }
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (activeTab !== "analytics" || !pendingPromotionsFocus.current) return;
    pendingPromotionsFocus.current = false;
    recentPromotionsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    recentPromotionsRef.current?.focus({ preventScroll: true });
  }, [activeTab]);

  const loadVacantPositions = useCallback(async () => {
    setVacantPositionsLoading(true);
    setVacantPositionsError(null);

    try {
      const options = await getDropdownOptions();
      setVacantPositions(options.vacantPlantillaItems ?? []);
    } catch (err) {
      console.error("Dashboard vacant positions loading error:", err);
      setVacantPositionsError(err);
    } finally {
      setVacantPositionsLoading(false);
    }
  }, []);

  const loadExportDetails = useCallback(async () => {
    setExportDetailsStatus("loading");

    try {
      // The whole official roster for the Plantilla Employee List, plus the
      // plantilla's vacant items. Kept separate from the directory's first
      // page so a UI lookup can never truncate the report.
      const [employees, options] = await Promise.all([
        getAllOfficialEmployeesForExport(),
        getDropdownOptions(),
      ]);

      setExportOfficialEmployees(employees);
      setVacantPositions(options.vacantPlantillaItems ?? []);
      setExportDetailsStatus("ready");
    } catch (err) {
      console.error("Dashboard export details loading error:", err);
      setExportDetailsStatus("error");
    }
  }, []);

  // Every export re-reads the roster, so the report cannot go stale after an
  // employee is added or after the directory loaded only its first page.
  const openExportPreview = () => {
    setExportSections(DEFAULT_OVERVIEW_SECTIONS);
    setExportOrgLevelCode("ALL");
    setExportPreviewOpen(true);
    loadExportDetails();
  };

  const openVacantPositions = () => {
    setActiveDialog("vacancies");
    // Every visit starts from the full list, never the last search.
    setVacantSearch("");
    loadVacantPositions();
  };

  useEffect(() => {
    if (!activeDialog) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setActiveDialog(null);
        setEmployeeDirectoryView(null);
        setEmployeeDirectorySearch("");
        setEmployeeDirectoryLoading(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [activeDialog]);

  const openEmployeeDirectory = (view) => {
    setEmployeeDirectoryView(view);
    setEmployeeDirectorySearch("");
    const alreadyLoaded =
      view === "official"
        ? officialEmployees.length > 0
        : contractEmployees.length > 0;
    if (alreadyLoaded) return;
    setEmployeeDirectoryLoading(true);
    const loader = view === "official" ? getAllEmployees() : getContractEmployees();
    loader
      .then((employees) => {
        if (view === "official") setOfficialEmployees(employees || []);
        else setContractEmployees(employees || []);
      })
      .catch((err) => console.error("Employee directory loading error:", err))
      .finally(() => setEmployeeDirectoryLoading(false));
  };

  // Loads dashboard stats. Pass { silent: true } for background auto-refresh
  // polls so they don't show the loader or replace live data with an error.
  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);

    try {
      // Contract list feeds the COS population graph. It runs in parallel
      // with the stats call; its failure never blanks the dashboard — the
      // graph alone falls back to the last data it had.
      const contractsPromise = getContractEmployees().catch((err) => {
        console.error("Dashboard contract list loading error:", err);
        return null;
      });

      const data = await getDashboardStats();

      const contracts = await contractsPromise;

      setStatistics(data.statistics);
      setEmployeeStatus(data.employeeStatus ?? []);
      setGender(data.gender ?? []);
      if (contracts) setContractEmployees(contracts);
      // upcomingBirthdays is NOT set here: the card is period-filtered and
      // loads its own data via loadBirthdays; the stats snapshot would clobber.
      setRetirementMonitoring(data.retirementMonitoring ?? []);

      if (!silent) setError(null);
    } catch (err) {
      if (!silent) {
        console.error("Dashboard loading error:", err);
        setError(err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboard();
  }, [loadDashboard]);

  // The Recent-Promotions list loads for the selected period on mount and
  // on every filter change — the card updates in place, no page reload.
  const loadPromotions = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setPromotionsLoading(true);
    const requestedPeriod = (promotionsPeriodRef.current = promotionPeriod);
    try {
      const data = await getRecentPromotions(requestedPeriod);
      if (promotionsPeriodRef.current !== requestedPeriod) return; // period changed meanwhile
      setRecentPromotions(data.promotions ?? []);
      setPromotionsError(null);
    } catch (err) {
      if (!silent) {
        console.error("Recent promotions loading error:", err);
        setPromotionsError(err);
      }
    } finally {
      if (!silent && promotionsPeriodRef.current === requestedPeriod) setPromotionsLoading(false);
    }
  }, [promotionPeriod]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPromotions();
  }, [loadPromotions]);

  // The Upcoming-Birthdays card shows the upcoming window. Frontend-
  // only: the rosters already carry date_of_birth (Official page list +
  // active COS/JO), so the card filters them client-side.
  const loadBirthdays = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setBirthdaysLoading(true);
    try {
      const [officials, contracts] = await Promise.all([
        getAllEmployees(),
        getContractEmployees(),
      ]);
      const combined = [...officials, ...contracts];
      // "all" = the upcoming window (next occurrence per person, wrapping
      // into next year when this year's birthday already passed) — the same
      // window the backend stats query uses. The old "year" window (today →
      // Dec 31 this year) dropped those people, so the card rendered empty
      // even with upcoming birthdays on record.
      setUpcomingBirthdays(filterBirthdays(combined, "all"));
      setAllBirthdays(
        combined
          .map(toBirthday)
          .filter(Boolean)
          .filter(((seenIds) => (birthday) =>
            seenIds.has(birthday.id) ? false : (seenIds.add(birthday.id), true))(new Set()))
          .sort((a, b) => a.month - b.month || a.day - b.day)
          .map(({ id, name, placeOfAssignment, month, day }) => ({
            id, name, placeOfAssignment, sex: null, month,
            date: `${MONTH_NAMES[month]} ${day}`,
          })),
      );
      setRecentBirthdays(recentBirthdaysFrom(combined));
      setBirthdaysError(null);
    } catch (err) {
      if (!silent) {
        console.error("Upcoming birthdays loading error:", err);
        setBirthdaysError(err);
      }
    } finally {
      if (!silent) setBirthdaysLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadBirthdays();
  }, [loadBirthdays]);

  // WebSocket events re-run only these dashboard counters, not every query.
  useRegisterRefresh(
    "dashboard",
    useCallback(() => Promise.allSettled([
      loadDashboard({ silent: true }),
      loadPromotions({ silent: true }),
      loadBirthdays({ silent: true }),
    ]), [loadDashboard, loadPromotions, loadBirthdays]),
  );

  // Auto-refresh in the background (30s) without flashing the loader. Both
  // polls run together: the 30s tick also re-evaluates the promotions and
  // birthdays windows against the current date, so a month/year rollover
  // shows up on its own.
  const isRefreshing = useAutoRefresh(() => {
    const poll = [
      loadDashboard({ silent: true }),
      loadPromotions({ silent: true }),
      loadBirthdays({ silent: true }),
    ];
    return Promise.allSettled(poll);
  });

  useEffect(() => {
  window.dispatchEvent(
    new CustomEvent("dashboard-refresh-status", {
      detail: {
        active: isRefreshing,
      },
    })
  );
}, [isRefreshing]);

  const employeeStatusChart = {
    labels: employeeStatus.map((item) => item.label),
    datasets: [
      {
        data: employeeStatus.map((item) => item.count),
        backgroundColor: employeeStatus.map((item) => getStatusColor(item.label)),
        borderWidth: 0,
      },
    ],
  };

  const genderTotal = gender.reduce((sum, item) => sum + item.count, 0);

  const genderChart = {
    labels: gender.map((item) => item.label),
    datasets: [
      {
        data: gender.map((item) => item.count),
        backgroundColor: gender.map((item) => getGenderColor(item.label)),
        borderWidth: 0,
      },
    ],
  };

  // COS/JO population by sex — split by contract type (employment_status_name).
  // Unknown or missing sex stays Unspecified, never folded into Male or Female.
  const countSex = (employees) =>
    employees.reduce(
      (counts, employee) => {
        const sex = String(employee.sex || "").trim();
        if (sex === "Male") counts.Male += 1;
        else if (sex === "Female") counts.Female += 1;
        else counts.Unspecified += 1;
        return counts;
      },
      { Male: 0, Female: 0, Unspecified: 0 },
    );

  const contractTypeLabel = (employee) =>
    String(employee.employment_status_name || "").trim();

  const cosCounts = countSex(
    contractEmployees.filter((c) => contractTypeLabel(c) === "Contract of Service"),
  );
  const joCounts = countSex(
    contractEmployees.filter((c) => contractTypeLabel(c) === "Job Order"),
  );

  const cosSexTotal = cosCounts.Male + cosCounts.Female + cosCounts.Unspecified;
  const joSexTotal = joCounts.Male + joCounts.Female + joCounts.Unspecified;
  const combinedPopulation = cosSexTotal + joSexTotal;

  // One donut: four segments. COS keeps blue/pink; JO gets its own colors
  // so the two categories are distinguishable at a glance.
  const cosJoDonutRows = [
    { label: "COS Male", count: cosCounts.Male, color: "#2563eb", pctBase: cosSexTotal },
    { label: "COS Female", count: cosCounts.Female, color: "#ec4899", pctBase: cosSexTotal },
    { label: "JO Male", count: joCounts.Male, color: "#0891b2", pctBase: joSexTotal },
    { label: "JO Female", count: joCounts.Female, color: "#a855f7", pctBase: joSexTotal },
    ...(cosCounts.Unspecified > 0
      ? [{ label: "COS Unspecified", count: cosCounts.Unspecified, color: "#6b7280", pctBase: cosSexTotal }]
      : []),
    ...(joCounts.Unspecified > 0
      ? [{ label: "JO Unspecified", count: joCounts.Unspecified, color: "#9ca3af", pctBase: joSexTotal }]
      : []),
  ];

  const cosJoDonutChart = {
    labels: cosJoDonutRows.map((row) => row.label),
    datasets: [
      {
        data: cosJoDonutRows.map((row) => row.count),
        backgroundColor: cosJoDonutRows.map((row) => row.color),
        borderWidth: 0,
      },
    ],
  };

  const sexDoughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: true,
        backgroundColor: "#1f2937",
        titleColor: "#ffffff",
        bodyColor: "#ffffff",
        padding: 12,
        cornerRadius: 8,
        titleFont: { family: "Arial", size: 13, weight: "bold" },
        bodyFont: { family: "Arial", size: 12 },
        callbacks: {
          label: (context) => {
            const value = context.raw;
            const total = context.dataset.data.reduce((a, b) => a + b, 0);
            const percentage = formatPercent(
              total > 0 ? (value / total) * 100 : 0,
            );
            return `${context.label}: ${value} (${percentage})`;
          },
        },
      },
    },
  };

  // The dashboard's data, as the PDF report takes it. The retirement card's
  // visible rows are used, so the exported list is the one on screen.
  const overviewReportState = () => ({
    statistics,
    employeeStatus,
    gender,
    cosJoRows: cosJoDonutRows,
    periodLabel: PROMOTION_PERIOD_LABELS[promotionPeriod],
    organizational: orgView,
    levelUnitCode: exportOrgLevelCode,
    recentPromotions,
    upcomingBirthdays,
    allBirthdays,
    recentBirthdays,
    birthdayExportMonth,
    retirement: {
      rows: retirementView?.rows ?? buildRetirementRows(retirementMonitoring),
      tabLabel: retirementView?.tabLabel ?? "All",
      search: retirementView?.search ?? "",
      year: retirementView?.year ?? "",
    },
    // The full roster the export itself loaded, never the directory's page.
    officialEmployees: exportOfficialEmployees,
    contractEmployees,
    vacantPositions,
  });

  // What the preview shows. A background refresh changes this, so the dialog
  // rebuilds the report it is showing instead of leaving it stale.
  const exportPreviewKey = [
    statistics.totalEmployees,
    statistics.officialCount,
    statistics.contractCount,
    statistics.vacantPlantilla,
    statistics.promotions,
    employeeStatus.length,
    gender.length,
    cosJoDonutRows.length,
    promotionPeriod,
    orgView?.unit?.code ?? "",
    orgView?.summary?.occupied ?? 0,
    orgView?.summary?.vacant ?? 0,
    orgView?.units?.length ?? 0,
    exportOrgLevelCode,
    recentPromotions.length,
    upcomingBirthdays.length,
    birthdayExportMonth,
    retirementView?.rows?.length ?? 0,
    retirementView?.tabLabel ?? "All",
    retirementView?.search ?? "",
    retirementView?.year ?? "",
    exportSections.join(","),
    exportDetailsStatus,
    exportOfficialEmployees.length,
    vacantPositions.length,
  ].join("|");

  // Vacant-position search runs client-side: the dialog already holds the
  // whole list from getDropdownOptions(). Matches the position title as well
  // as the plantilla code and the unit/place it belongs to.
  const vacancyQuery = vacantSearch.trim().toLowerCase();
  const visibleVacantPositions = vacancyQuery
    ? vacantPositions.filter((position) =>
        [
          position.position_title,
          position.operating_unit_name,
          position.plantilla_place_name,
          vacancyCode(position),
        ].some((value) => value?.toLowerCase().includes(vacancyQuery)),
      )
    : vacantPositions;

  const directoryEmployees = useMemo(() => {
    const source =
      employeeDirectoryView === "official"
        ? officialEmployees
        : employeeDirectoryView === "contract"
          ? contractEmployees
          : [];
    // One row per person — the contract roster can list the same person twice.
    const seen = new Set();
    const unique = source.filter((employee) => {
      const key = employee.employee_id ?? employee.id ?? employee.full_name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const query = employeeDirectorySearch.trim().toLowerCase();
    if (!query) return unique;
    return unique.filter((employee) => {
      const name = String(
        employee.full_name ||
          `${employee.first_name || ""} ${employee.last_name || ""}`.trim(),
      ).toLowerCase();
      const position = String(
        employee.position_title || employee.position || "",
      ).toLowerCase();
      return name.includes(query) || position.includes(query);
    });
  }, [
    employeeDirectoryView,
    officialEmployees,
    contractEmployees,
    employeeDirectorySearch,
  ]);

  return (
    <>
      <Helmet>
        <title>Overview | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="dashboard dashboard--tabbed">
        <div className="dashboard-header">
          <div>
            <h1>
              Human Resource Dashboard 
            </h1>
          </div>

          <button
            type="button"
            className="dashboard-export-button"
            onClick={openExportPreview}
            disabled={loading || Boolean(error)}
          >
            <FileDown size={16} />
            <span>Export PDF</span>
          </button>
        </div>

        {!loading && error && (
          <LoadStateMessage
            variant="error"
            title="Couldn't load the dashboard"
            detail={error}
          />
        )}

        {!error && (
          <>
            <div className="stats-grid">
              <button
                type="button"
                className="stat-card"
                aria-haspopup="dialog"
                aria-label={loading ? "Total Official Employees. Loading..." : `Total Official Employees: ${statistics.totalEmployees}. Choose an employee directory.`}
                onClick={() => {
                  if (loading) return;
                  setEmployeeDirectoryView(null);
                  setEmployeeDirectorySearch("");
                  setActiveDialog("employee-directories");
                }}
                disabled={loading}
              >
                <span className="stat-icon blue">
                  <Users size={30} />
                </span>
                <span className="stat-card-copy">
                  <span>Total Official Employees</span>
                  <span className={`stat-value${loading ? " stat-value--loading" : ""}`}>{loading ? "\u00A0" : statistics.totalEmployees}</span>
                </span>
              </button>

              <button
                type="button"
                className="stat-card"
                aria-label={loading ? "Plantilla Employees. Loading..." : `Permanent Employees: ${statistics.officialCount}. Open the official employee directory.`}
                onClick={() => !loading && navigate("/employees")}
                disabled={loading}
              >
                <span className="stat-icon red">
                  <UserCheck size={30} />
                </span>
                <span className="stat-card-copy">
                  <span>Plantilla Employees</span>
                  <span className={`stat-value${loading ? " stat-value--loading" : ""}`}>{loading ? "\u00A0" : statistics.officialCount}</span>
                </span>
              </button>

              <button
                type="button"
                className="stat-card"
                aria-label={loading ? "Contract of Service/Job Order Employees. Loading..." : `Contract Employees: ${statistics.contractCount}. Open the Contract of Service directory.`}
                onClick={() => !loading && navigate("/contract-of-service")}
                disabled={loading}
              >
                <span className="stat-icon orange">
                  <Briefcase size={30} />
                </span>
                <span className="stat-card-copy">
                  <span>Contract of Service/Job Order Employees</span>
                  <span className={`stat-value${loading ? " stat-value--loading" : ""}`}>{loading ? "\u00A0" : statistics.contractCount}</span>
                </span>
              </button>

              <button
                type="button"
                className="stat-card"
                aria-haspopup="dialog"
                aria-label={loading ? "Vacant Plantilla Positions. Loading..." : `Vacant Plantilla Positions: ${statistics.vacantPlantilla}. View available vacant plantilla positions.`}
                onClick={() => !loading && openVacantPositions()}
                disabled={loading}
              >
                <span className="stat-icon amber yellow">
                  <Briefcase size={30} />
                </span>
                <span className="stat-card-copy">
                  <span>Vacant Plantilla Positions</span>
                  <span className={`stat-value${loading ? " stat-value--loading" : ""}`}>{loading ? "\u00A0" : statistics.vacantPlantilla}</span>
                </span>
              </button>

              <button
                type="button"
                className="stat-card"
                aria-label={loading ? "Promotions This Year. Loading..." : `Promotions This Year: ${statistics.promotions}. Go to recent promotions.`}
                onClick={() => !loading && focusRecentPromotions()}
                disabled={loading}
              >
                <span className="stat-icon green">
                  <TrendingUp size={30} />
                </span>
                <span className="stat-card-copy">
                  <span>Promotions This Year</span>
                  <span className={`stat-value${loading ? " stat-value--loading" : ""}`}>{loading ? "\u00A0" : statistics.promotions}</span>
                </span>
              </button>
            </div>

            <div
              className="dashboard-tabs"
              role="tablist"
              aria-label="Dashboard sections"
            >
              {DASHBOARD_TABS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`dashboard-tab-${key}`}
                  aria-selected={activeTab === key}
                  aria-controls={`dashboard-panel-${key}`}
                  className={`dashboard-tab${activeTab === key ? " dashboard-tab--active" : ""}`}
                  onClick={() => selectTab(key)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="dashboard-body">
              {activeTab === "organizational" && (
                <section
                  className="dashboard-tabpanel dashboard-tabpanel--fit"
                  id="dashboard-panel-organizational"
                  role="tabpanel"
                  aria-labelledby="dashboard-tab-organizational"
                >
                  <OrganizationalUnitDashboard onViewChange={handleOrgView} />
                </section>
              )}

              {activeTab === "analytics" && (
                <section
                  className="dashboard-tabpanel dashboard-tabpanel--analytics"
                  id="dashboard-panel-analytics"
                  role="tabpanel"
                  aria-labelledby="dashboard-tab-analytics"
                >
                  <div className="dashboard-grid dashboard-grid--tab">
              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Official Employee Status</h3>
                
                </div>
                <div className="chart-container">
                  <Doughnut
                    data={employeeStatusChart}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { display: false },
                        tooltip: {
                          enabled: true,
                          backgroundColor: "#1f2937",
                          titleColor: "#ffffff",
                          bodyColor: "#ffffff",
                          padding: 12,
                          cornerRadius: 8,
                          titleFont: { family: "Arial", size: 13, weight: "bold" },
                          bodyFont: { family: "Arial", size: 12 },
                          callbacks: {
                            label: (context) => {
                              const value = context.raw;
                              const total = context.dataset.data.reduce((a, b) => a + b, 0);
                              const percentage = formatPercent(
                                total > 0 ? (value / total) * 100 : 0,
                              );
                              return `${context.label}: ${value} (${percentage})`;
                            },
                          },
                        },
                      },
                    }}
                  />
                </div>
                <div className="chart-details">
                  <div className="chart-total">
                    <span className="total-label">Total Employees</span>
                    <span className="total-value">{employeeStatus.reduce((sum, item) => sum + item.count, 0)}</span>
                  </div>
                  <div className="chart-breakdown">
                    {employeeStatus.map((item) => (
                      <div key={item.label} className="breakdown-item" style={{ "--item-color": getStatusColor(item.label) }}>
                        <span className="breakdown-dot" />
                        <span className="breakdown-label">{item.label}</span>
                        <span className="breakdown-value">{item.count} ({formatPercent(item.count / employeeStatus.reduce((s, i) => s + i.count, 0) * 100)})</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className="dashboard-card"
                id="recent-promotions"
                ref={recentPromotionsRef}
                tabIndex={-1}
              >
                <div className="card-header">
                  <h3>Recent Promotions</h3>
                  <div className="promotion-period-filter" role="group" aria-label="Promotions period">
                    {[
                      { value: "month", label: "This Month" },
                      { value: "year", label: "This Year" },
                      { value: "all", label: "All Time" },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`promotion-period-filter__option${promotionPeriod === option.value ? " promotion-period-filter__option--active" : ""}`}
                        aria-pressed={promotionPeriod === option.value}
                        onClick={() => setPromotionPeriod(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="list-group">
                  {promotionsLoading ? (
                    <LoadStateMessage variant="loading" title="Loading promotions..." />
                  ) : promotionsError ? (
                    <LoadStateMessage
                      variant="error"
                      title="Couldn't load promotions"
                      detail={promotionsError}
                    />
                  ) : recentPromotions.length > 0 ? (
                    recentPromotions.map((employee) => (
                      <div className="list-item" key={employee.id}>
                        <span className="list-avatar list-avatar-promotion">
                          {getInitials(employee.first_name, employee.last_name, employee.name)}
                        </span>
                        <div>
                          <h4>{employee.name}</h4>
                          <p>{employee.position}</p>
                        </div>
                        <span className="list-item-date">{employee.date || "No effective date"}</span>
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      icon={TrendingUp}
                      title="No promotions found for this period."
                      compact
                    />
                  )}
                </div>
              </div>

              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Plantilla Employee Population</h3>
                  <span>Male vs. Female</span>
                </div>
                <div className="chart-container gender-chart-container">
                  {genderTotal > 0 ? (
                    <Doughnut
                      data={genderChart}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                          legend: { display: false },
                          tooltip: {
                            enabled: true,
                            backgroundColor: "#1f2937",
                            titleColor: "#ffffff",
                            bodyColor: "#ffffff",
                            padding: 12,
                            cornerRadius: 8,
                            titleFont: { family: "Arial", size: 13, weight: "bold" },
                            bodyFont: { family: "Arial", size: 12 },
                            callbacks: {
                              label: (context) => {
                                const value = context.raw;
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = formatPercent(
                                  total > 0 ? (value / total) * 100 : 0,
                                );
                                return `${context.label}: ${value} (${percentage})`;
                              },
                            },
                          },
                        },
                      }}
                    />
                  ) : (
                    <div className="cos-jo-empty">No records</div>
                  )}
                </div>
                <div className="chart-details">
                  <div className="chart-total">
                    <span className="total-label">Total Employees</span>
                    <span className="total-value">{genderTotal}</span>
                  </div>
                  <div className="chart-breakdown">
                    {gender.map((item) => (
                      <div key={item.label} className="breakdown-item" style={{ "--item-color": getGenderColor(item.label) }}>
                        <span className="breakdown-dot" />
                        <span className="breakdown-label">{item.label}</span>
                        <span className="breakdown-value">{item.count} ({genderTotal > 0 ? formatPercent(item.count / genderTotal * 100) : "0%"})</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Contract of Service/Job Order Population</h3>
                  <span>Male vs. Female</span>
                </div>

                <div className="cos-jo-body">
                  <div className="cos-jo-donut">
                    <div className="chart-container gender-chart-container">
                      {combinedPopulation > 0 ? (
                        <Doughnut data={cosJoDonutChart} options={sexDoughnutOptions} />
                      ) : (
                        <div className="cos-jo-empty">No records</div>
                      )}
                    </div>
                    <div className="chart-breakdown cos-jo-legend">
                      {cosJoDonutRows.map((row) => (
                        <div
                          key={row.label}
                          className="breakdown-item"
                          style={{ "--item-color": row.color }}
                        >
                          <span className="breakdown-dot" />
                          <span className="breakdown-label">{row.label}</span>
                          <span className="breakdown-value">
                            {row.count} ({row.pctBase > 0 ? formatPercent((row.count / row.pctBase) * 100) : "0%"})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="cos-jo-summary">
                    <div className="cos-jo-summary-item">
                      <span className="cos-jo-summary-label">Combined Total Population</span>
                      <span className="cos-jo-summary-value">{combinedPopulation}</span>
                    </div>
                    <div className="cos-jo-summary-item">
                      <span className="cos-jo-summary-label">Total COS Population</span>
                      <span className="cos-jo-summary-value">{cosSexTotal}</span>
                    </div>
                    <div className="cos-jo-summary-item">
                      <span className="cos-jo-summary-label">Total JO Population</span>
                      <span className="cos-jo-summary-value">{joSexTotal}</span>
                    </div>
                  </div>
                </div>
              </div>

                  </div>
                </section>
              )}

              {activeTab === "birthdays" && (
                <section
                  className="dashboard-tabpanel dashboard-tabpanel--fit"
                  id="dashboard-panel-birthdays"
                  role="tabpanel"
                  aria-labelledby="dashboard-tab-birthdays"
                >
              <div className="dashboard-card birthday-card">
                <div className="card-header">
                  <h3>Upcoming Birthdays</h3>
                </div>
                {birthdaysLoading ? (
                  <LoadStateMessage variant="loading" title="Loading birthdays..." />
                ) : birthdaysError ? (
                  <LoadStateMessage
                    variant="error"
                    title="Couldn't load birthdays"
                    detail={birthdaysError}
                  />
                ) : (
                  <BirthdayCalendar birthdays={upcomingBirthdays} />
                )}
              </div>
                </section>
              )}

              {activeTab === "retirement" && (
                <section
                  className="dashboard-tabpanel dashboard-tabpanel--fit"
                  id="dashboard-panel-retirement"
                  role="tabpanel"
                  aria-labelledby="dashboard-tab-retirement"
                >
                  <RetirementMonitoringCard
                    employees={retirementMonitoring}
                    onViewChange={handleRetirementView}
                  />
                </section>
              )}
            </div>
          </>
        )}
      </div>

      {exportPreviewOpen && (
        <ExportPreviewModal
          title="Export Human Resource Dashboard"
          formats={["pdf"]}
          formatHints={{ pdf: "Dashboard report on the official letterhead" }}
          buildPdf={() =>
            exportOverviewPDF(overviewReportState(), {
              save: false,
              sections: exportSections,
            })
          }
          onDownload={{
            pdf: () =>
              exportOverviewPDF(overviewReportState(), {
                sections: exportSections,
              }),
          }}
          sections={{
            options: OVERVIEW_SECTIONS,
            selected: exportSections,
            onChange: setExportSections,
            // The detail lists are fetched when the dialog opens; the
            // checklist says so until they arrive.
            note:
              exportDetailsStatus === "loading"
                ? "Loading employee and vacancy details..."
                : exportDetailsStatus === "error"
                  ? "Employee and vacancy details could not be loaded."
                  : null,
          }}
          previewKey={exportPreviewKey}
          birthdayMonth={birthdayExportMonth}
          onBirthdayMonthChange={setBirthdayExportMonth}
          orgLevelUnit={exportOrgLevelCode}
          onOrgLevelUnitChange={setExportOrgLevelCode}
          orgUnitOptions={(orgView?.units || []).map((unit) => ({
            value: unit.code,
            label: unit.isAll
              ? "All Organizational Units"
              : `${unit.code} — ${unit.name}`,
          }))}
          onClose={() => setExportPreviewOpen(false)}
        />
      )}

      {activeDialog &&
        createPortal(
          <div
            className="dashboard-dialog-backdrop"
            onMouseDown={() => {
              setActiveDialog(null);
              setEmployeeDirectoryView(null);
              setEmployeeDirectorySearch("");
              setEmployeeDirectoryLoading(false);
            }}
          >
            <section
              className="dashboard-drilldown-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="dashboard-drilldown-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="dashboard-dialog-header">
                <div>
                  <h2 id="dashboard-drilldown-title">
                    {activeDialog === "employee-directories"
                      ? employeeDirectoryView === "official"
                        ? "Official Employees"
                        : employeeDirectoryView === "contract"
                          ? "Contract Employees"
                          : "Total Employees"
                      : "Vacant Positions"}
                  </h2>
                  <p>
                    {activeDialog === "employee-directories"
                      ? employeeDirectoryView
                        ? `${
                            employeeDirectoryView === "official"
                              ? officialEmployees.length
                              : contractEmployees.length
                          } employees`
                        : "Choose an employee directory to view."
                      : `${statistics.vacantPlantilla} available plantilla positions`}
                  </p>
                </div>
                <button
                  type="button"
                  className="dashboard-dialog-close"
                  aria-label="Close dialog"
                  onClick={() => {
                    setActiveDialog(null);
                    setEmployeeDirectoryView(null);
                    setEmployeeDirectorySearch("");
                    setEmployeeDirectoryLoading(false);
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              {activeDialog === "employee-directories" ? (
                employeeDirectoryView === null ? (
                  <div className="dashboard-directory-options">
                    <button
                      type="button"
                      onClick={() => openEmployeeDirectory("official")}
                    >
                      <span>Official Employees</span>
                      <strong>{statistics.officialCount}</strong>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEmployeeDirectory("contract")}
                    >
                      <span>Contract Employees</span>
                      <strong>{statistics.contractCount}</strong>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="dashboard-directory-back-row">
                      <button
                        type="button"
                        className="dashboard-directory-back"
                        onClick={() => {
                          setEmployeeDirectoryView(null);
                          setEmployeeDirectorySearch("");
                        }}
                      >
                        ← Back to categories
                      </button>
                    </div>

                    <div className="dashboard-vacancy-search">
                      <div className="dashboard-vacancy-search-field">
                        <Search
                          size={16}
                          className="dashboard-vacancy-search-icon"
                          aria-hidden="true"
                        />

                        <input
                          type="text"
                          className="dashboard-vacancy-search-input"
                          placeholder="Search by name or position"
                          aria-label="Search employees"
                          value={employeeDirectorySearch}
                          onChange={(event) =>
                            setEmployeeDirectorySearch(event.target.value)
                          }
                        />

                        {employeeDirectorySearch && (
                          <button
                            type="button"
                            className="dashboard-vacancy-search-clear"
                            aria-label="Clear search"
                            onClick={() => setEmployeeDirectorySearch("")}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="dashboard-vacancy-list">
                      {employeeDirectoryLoading ? (
                        <LoadStateMessage
                          variant="loading"
                          title="Loading employees..."
                        />
                      ) : directoryEmployees.length === 0 &&
                        employeeDirectorySearch ? (
                        <EmptyState
                          icon={Search}
                          title="No employees match your search."
                          compact
                        />
                      ) : directoryEmployees.length === 0 ? (
                        <EmptyState
                          icon={Users}
                          title="No employees found."
                          compact
                        />
                      ) : (
                        <ul>
                          {directoryEmployees.map((employee) => {
                            const name =
                              employee.full_name ||
                              `${employee.first_name || ""} ${employee.last_name || ""}`.trim() ||
                              "—";
                            const position =
                              employee.position_title ||
                              employee.position ||
                              "—";
                            return (
                              <li key={employee.employee_id ?? employee.id ?? name}>
                                <div>
                                  <strong>{name}</strong>
                                  <span>{position}</span>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </>
                )
              ) : (
                <>
                  {/* Search sits above the list and only appears once there
                      is something to filter. */}
                  {!vacantPositionsLoading &&
                    !vacantPositionsError &&
                    vacantPositions.length > 0 && (
                      <div className="dashboard-vacancy-search">
                        <div className="dashboard-vacancy-search-field">
                          <Search
                            size={16}
                            className="dashboard-vacancy-search-icon"
                            aria-hidden="true"
                          />

                          <input
                            type="text"
                            className="dashboard-vacancy-search-input"
                            placeholder="Search vacant positions"
                            aria-label="Search vacant positions"
                            value={vacantSearch}
                            onChange={(event) =>
                              setVacantSearch(event.target.value)
                            }
                          />

                          {vacantSearch && (
                            <button
                              type="button"
                              className="dashboard-vacancy-search-clear"
                              aria-label="Clear search"
                              onClick={() => setVacantSearch("")}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  <div className="dashboard-vacancy-list">
                    {vacantPositionsLoading ? (
                      <LoadStateMessage
                        variant="loading"
                        title="Loading vacant positions..."
                      />
                    ) : vacantPositionsError ? (
                      <div className="dashboard-vacancy-error">
                        <LoadStateMessage
                          variant="error"
                          title="Couldn't load vacant positions"
                          detail={vacantPositionsError}
                        />
                        <button
                          type="button"
                          onClick={loadVacantPositions}
                        >
                          Try again
                        </button>
                      </div>
                    ) : vacantPositions.length === 0 ? (
                      <EmptyState
                        icon={Briefcase}
                        title="No vacant positions."
                        compact
                      />
                    ) : visibleVacantPositions.length === 0 ? (
                      <EmptyState
                        icon={Search}
                        title="No vacant positions match your search."
                        compact
                      />
                    ) : (
                      <ul>
                        {visibleVacantPositions.map((position, index) => (
                          <li key={position.plantilla_id}>
                            <span className="dashboard-vacancy-index">{index + 1}</span>
                            <div className="dashboard-vacancy-details">
                              <strong>{position.position_title}</strong>
                              <span>
                                {position.plantilla_place_name ||
                                  "Assignment not specified"}
                              </span>
                            </div>
                            <span className="dashboard-vacancy-code">
                              {vacancyCode(position)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
