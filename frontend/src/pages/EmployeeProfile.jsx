import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import usePermission from "../hooks/usePermission";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  getEmployeeById,
  editEmployee,
  deleteEmployee,
  appendServiceRecord,
  getServiceRecordHistory,
  getDropdownOptions,
  getSuspensions,
  createSuspension,
  updateSuspension,
  removeSuspension,
} from "../api/employeeApi";
import { getEmployeeLeaveLedger } from "../api/leaveApi";
import { ArrowLeft, TrendingUp, Pencil } from "lucide-react";
import ConfirmDialog from "../components/ui/ConfirmDialog";

import ProfileHeader from "../components/employees/ProfileHeader";
import ProfileTabs from "../components/employees/ProfileTabs";
import Suspension from "../components/employees/Suspension";
import InfoCard from "../components/ui/InfoCard";
import InfoRow from "../components/ui/InfoRow";
import EditableRow from "../components/ui/EditableRow";
import AutoGrowTextarea from "../components/ui/AutoGrowTextarea";
import ServiceRecord from "./ServiceRecord";
import usePhilippineToday from "../hooks/usePhilippineToday";
import { isActiveSuspension } from "../utils/suspensionStatus";
import { plantillaFromEmployee } from "../utils/employeeRecord";
import LeaveRecordsTab from "../components/leave/LeaveRecordsTab";
import Promote from "../components/employees/Promote";
import SuspensionForm from "../components/employees/SuspensionForm";
import RemoveSuspensionForm from "../components/employees/RemoveSuspensionForm";
import NotSpecified from "../components/ui/NotSpecified";
import EmptyStateLabel from "../components/ui/EmptyStateLabel";
import NotFound from "../pages/NotFound";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import { useRegisterRefresh } from "../context/RefreshContext";
import { getAppointmentSummary, getEmploymentStatusDisplay } from "../utils/serviceRecord";
import { formatDisplayDate } from "../utils/date";
import { formatTinDisplay, formatTinInput, normalizeTin, TIN_MAX_DIGITS } from "../utils/tin";
import { normalizeMobileNumber, formatMobileDisplay } from "../utils/validation";
import { toUpperName, upperTextFields, formatSuffix } from "../utils/nameFormat";
import { formatEmployeeName } from "../utils/display";
import { previewSignature } from "../utils/employeeSelection";
import { showError, showSuccess, showWarning } from "../utils/toast";
import { getMe } from "../api/authApi";
import {
  exportEmployeePersonalPDF,
  exportEmployeePersonalXLSX,
  exportEmployeeProfileAllDataPDF,
  exportEmployeeServiceRecordsPDF,
  exportEmployeeSuspensionRecordsPDF,
  personalXlsxPreview,
  PROFILE_EXPORT_OPTIONS,
} from "../utils/employeeExport";

import CertificateModal from "../components/certificates/CertificateModal";
import CertificateHistory from "../components/certificates/CertificateHistory";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";
import HistoricalRecordBanner from "../components/archive/HistoricalRecordBanner";
import HistoricalRecordComparison from "../components/archive/HistoricalRecordComparison";
import {
  exportEmployeeServiceRecordsXLSX,
  buildServiceRecordXLSXPreview,
} from "../utils/exportServiceRecordXLSX";
import {
  exportEmployeeLeaveRecordsPDF,
  exportEmployeeLeaveRecordsXLSX,
  buildLeaveRecordXLSXPreview,
  createLeaveRecordDetails,
  leaveRecordYears,
  leaveRecordsForYear,
  LEAVE_RECORD_DETAIL_FIELDS,
} from "../utils/leaveRecordExport";
import {
  exportEmployeeProfileXLSX,
  profileAllDataXlsxPreview,
} from "../utils/exportProfileXLSX";
import {
  createServiceRecordDetails,
  SERVICE_RECORD_DETAIL_FIELDS,
} from "../utils/serviceRecordForm";
import { Helmet } from "react-helmet-async";
import { archiveEmployee, getEmployeeHistoricalRecord } from "../api/recordStateApi";
import { getExportDefaults } from "../utils/exportDefaults";
import { loadExportDefaults } from "../utils/exportDefaultsLoader";

import "../styles/pages/EmployeeProfile.css";
import DatePicker from "../components/ui/DatePicker";
import SexRadio from "../components/ui/SexRadio";
import { ComboField } from "../components/ui/FormFields";
import PersonalInfoForm from "../components/employees/PersonalInfoForm";
import {
  CIVIL_STATUS_OPTIONS,
  CITIZENSHIP_OPTIONS,
} from "../utils/profileOptions";

// Personal Information fields this record edits, in display order. Keys match
// the PUT /employees/:id payload.
const EMPLOYEE_PERSONAL_FIELDS = [
  "last_name",
  "first_name",
  "middle_name",
  "suffix_name",
  "maiden_first_name",
  "maiden_middle_name",
  "maiden_last_name",
  "sex",
  "date_of_birth",
  "birthplace",
  "civil_status_code",
  "citizenship_code",
  "tin",
  "eligibility",
];

const EMPLOYEE_CONTACT_FIELDS = [
  "email_address",
  "mobile_number",
  "residential_address",
];

// Backend field names → this form's draft keys, so a server validation
// failure lands beside the input that caused it.
const PERSONAL_SERVER_FIELD_MAP = {
  first_name: "first_name",
  middle_name: "middle_name",
  last_name: "last_name",
  suffix_name: "suffix_name",
  sex: "sex",
  date_of_birth: "date_of_birth",
  birthplace: "birthplace",
  civil_status: "civil_status_code",
  civil_status_code: "civil_status_code",
  maiden_first_name: "maiden_first_name",
  maiden_middle_name: "maiden_middle_name",
  maiden_last_name: "maiden_last_name",
  citizenship: "citizenship_code",
  citizenship_code: "citizenship_code",
  tin: "tin",
  tin_number: "tin",
  eligibility: "eligibility",
};

function mapPersonalServerErrors(fields = {}) {
  const mapped = {};

  for (const [key, message] of Object.entries(fields)) {
    const target = PERSONAL_SERVER_FIELD_MAP[key];
    if (target) mapped[target] = String(message);
  }

  return mapped;
}

export default function EmployeeProfile() {
  // =========================================================
  // ROUTE
  // =========================================================

  const { id } = useParams();

  const navigate = useNavigate();
  const location = useLocation();
  // Preserve the Employees list URL (with filters) when returning from a profile.
  // Prefer router state, then the URL, then sessionStorage fallback.
  let listReturnTo = location.state?.returnTo;
  if (!listReturnTo) {
    try {
      listReturnTo = sessionStorage.getItem("employees:listUrl") || "/employees";
    } catch {
      listReturnTo = "/employees";
    }
  }

  // =========================================================
  // TAB STATE
  // =========================================================

  const [activeTab, setActiveTab] = useState(() => {
    const tab = location.state?.tab;
    return ["personal", "suspension", "history", "certificates"].includes(tab)
      ? tab
      : "personal";
  });

  // =========================================================
  // INLINE FIELD EDIT STATE
  // One field at a time — see INLINE FIELD EDITING below.
  // =========================================================

  // Field-level errors returned by the backend on save (e.g. duplicate TIN).
  // =========================================================
  // DELETE CONFIRMATION STATE
  // =========================================================

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  // Error from a failed archive request. Shown inside the confirm dialog
  // (mirroring the promotion "Try Again" pattern) so the user can retry
  // without the dialog closing; a success keeps the record on its way out
  // of this page.
  const [archiveError, setArchiveError] = useState(null);

  const [deletingEmployee, setDeletingEmployee] = useState(false);

  // =========================================================
  // PROMOTION FORM STATE
  // =========================================================

  const [showPromoteForm, setShowPromoteForm] = useState(false);
  const [showSuspensionForm, setShowSuspensionForm] = useState(false);
  // Set only when an active row's Edit action opens the form; null = Add.
  const [editingSuspension, setEditingSuspension] = useState(null);
  const [showRemoveSuspensionForm, setShowRemoveSuspensionForm] = useState(false);
  const [myPermissions, setMyPermissions] = useState(null);
  // Which promotion flow was launched: "new-position" (Promote
  // button) or "same-position" (dedicated Step Increment button).
  const [promotionMode, setPromotionMode] = useState("new-position");
  const [showPromoteConfirm, setShowPromoteConfirm] = useState(false);
  const [pendingPromotionData, setPendingPromotionData] = useState(null);
const [promoting, setPromoting] = useState(false);
  const [promotionError, setPromotionError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Certificate/COE modal — opens with pre-filled values instead of
  // downloading immediately, so HR can verify before printing.
  const [certificateValues, setCertificateValues] = useState(null);
  const [certificateHistoryRefreshKey, setCertificateHistoryRefreshKey] = useState(0);

  // Export preview modal — the Export dropdown picks WHICH document
  // ("all", "personal", "history", "leave", "suspension"), then this holds that
  // choice so the modal can preview it before it is downloaded.
  const [exportTarget, setExportTarget] = useState(null);

  // =========================================================
  // SHARED SUCCESS MODAL STATE
  // =========================================================

  // =========================================================
  // EMPLOYEE STATE
  // =========================================================

  const [employeeData, setEmployeeData] = useState(null);

  // Archived/trashed records are read-only; this carries the backend's
  // untouched historical facts used by the banner and comparison tab.
  const [historicalInfo, setHistoricalInfo] = useState(null);
  const [historicalLoaded, setHistoricalLoaded] = useState(false);

  const [suspensionHistory, setSuspensionHistory] = useState([]);
  const todayKey = usePhilippineToday();
  const activeSuspension = (suspensionHistory || []).find(
    (row) => row.suspension_id && isActiveSuspension(row, todayKey),
  ) || null;
  const suspensionRestrictionActive = Boolean(activeSuspension);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  const [serviceRecords, setServiceRecords] = useState(null);
  // Leave records are fetched on demand when the Leave Records export opens,
  // because the profile's leave tab owns its own ledger request.
  const [leaveRecords, setLeaveRecords] = useState(null);
  // The Leave Record export year: "all" or a specific year from the ledger.
  const [leaveExportYear, setLeaveExportYear] = useState("all");
  const leaveExportYearOptions = useMemo(
    () => leaveRecordYears(leaveRecords || []),
    [leaveRecords],
  );
  // The ledger endpoint answers for a single year (the newest when no year is
  // asked for), but it returns every year in recordsByYear - so the export can
  // print one table per year, old years included, from one request.
  const fetchLeaveRecords = useCallback(async () => {
    const response = await getEmployeeLeaveLedger(id);
    const byYear = response?.recordsByYear;
    if (byYear && typeof byYear === "object") {
      const records = Object.values(byYear).flat().filter(Boolean);
      if (records.length) return records;
    }
    return Array.isArray(response?.records) ? response.records : [];
  }, [id]);
  // The history fetch runs alongside the profile load. Key the preview on the
  // rows it covers so it rebuilds when they arrive (or change) — otherwise the
  // modal keeps showing the empty table it generated on open.
  const serviceRecordPreviewKey = useMemo(
    () => previewSignature(exportTarget, serviceRecords || []),
    [exportTarget, serviceRecords],
  );
  const leaveRecordPreviewKey = useMemo(
    () => previewSignature("leave", leaveRecords || []),
    [leaveRecords],
  );
  const exportPreviewKey =
    exportTarget === "leave"
      ? `${leaveRecordPreviewKey}|${leaveExportYear}`
      : serviceRecordPreviewKey;
  const [openAddServiceRecord, setOpenAddServiceRecord] = useState(false);

  useEffect(() => {
    if (!suspensionRestrictionActive) return;
    // Close any restricted flow that was opened before another session added a suspension.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCertificateValues(null);
    setShowPromoteForm(false);
    setShowPromoteConfirm(false);
    setPendingPromotionData(null);
    setShowDeleteConfirm(false);
    setShowArchiveConfirm(false);
    setArchiveError(null);
  }, [suspensionRestrictionActive]);

  useEffect(() => {
    let active = true;
    getMe().then((me) => {
      if (active) setMyPermissions(me?.permissions ?? null);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleAddServiceRecord = () => {
    setActiveTab("history");
    setOpenAddServiceRecord(true);
  };

  // The Service Record form's details — the values the HR officer may edit
  // in the export preview before the form is written.
  const [serviceRecordDetails, setServiceRecordDetails] = useState(null);

  // The Leave Record's header and certification values. They start from the
  // employee and the ledger (place of assignment, the ledger's oldest date,
  // today's date) and the HR officer's edits override them.
  const [leaveRecordEdits, setLeaveRecordEdits] = useState(null);
  const leaveRecordDefaults = useMemo(
    () => createLeaveRecordDetails(employeeData, leaveRecords || []),
    [employeeData, leaveRecords],
  );
  const leaveRecordDetails = useMemo(
    () => ({ ...leaveRecordDefaults, ...(leaveRecordEdits || {}) }),
    [leaveRecordDefaults, leaveRecordEdits],
  );

  // =========================================================
  // EDITABLE PERSONAL INFORMATION
  // =========================================================

  const [personalData, setPersonalData] = useState({
    first_name: "",
    middle_name: "",
    last_name: "",
    suffix_name: "",
    sex: "",
    date_of_birth: "",
    birthplace: "",
    civil_status_code: "",
    maiden_first_name: "",
    maiden_middle_name: "",
    maiden_last_name: "",
    citizenship_code: "",
    tin: "",
    eligibility: "",
  });

  // =========================================================
  // EDITABLE CONTACT INFORMATION
  // =========================================================

  const [contactData, setContactData] = useState({
    email_address: "",
    mobile_number: "",
    residential_address: "",
  });

  const [plantillaData, setPlantillaData] = useState({
    plantillaId: "",
    step: "",
    positionTitle: "",
    salaryGrade: "",
    area: "",
    areaType: "",
    positionLevel: "",
    ppaAttribution: "",
    operatingUnit: "",
    placeOfAssignment: "",
  });
  const [plantillaItems, setPlantillaItems] = useState([]);

  // =========================================================
  // EDITABLE SUSPENSION INFORMATION
  // =========================================================

  const [showSuspensionDeleteConfirm, setShowSuspensionDeleteConfirm] =
    useState(false);

  // Required removal reason — recorded in the backend audit history with the
  // original suspension values when the suspension is soft-removed.
  const [suspensionRemovalReason, setSuspensionRemovalReason] = useState("");

  // Suspension tab editing: the latest record is added/updated through the
  // DB endpoints; the history table always shows the full stored ledger.

  const normalizeSuspensionHistory = (value) => {
    if (Array.isArray(value)) {
      return value.filter(Boolean);
    }

    if (value && typeof value === "object") {
      return [value];
    }

    return [];
  };

  useEffect(() => {
    let cancelled = false;
    getDropdownOptions()
      .then((options) => {
        if (!cancelled) setPlantillaItems(options.plantillaItems || []);
      })
      .catch(() => {
        if (!cancelled) setPlantillaItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // =========================================================
  // LOAD EMPLOYEE
  // =========================================================

  // Monotonic token so a slow response from a previous employee (or a
  // duplicate in-flight request) can never overwrite the current one.
  const requestIdRef = useRef(0);
  // Shared sequence for every employee-detail fetch (initial load, box save,
  // post-mutation refresh) so a slower OLDER response can never overwrite a
  // newer employee row — the stale Plantilla Item Number failure mode.
  const detailSeqRef = useRef(0);
  // Set when a mutation already awaited the fresh row; the refreshKey effect
  // consumes it so the profile is not fetched twice for the same change.
  const detailAlreadyFreshRef = useRef(false);

  const loadEmployeeData = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const isStale = () => requestId !== requestIdRef.current;

    // Drop any leftover state from the previous employee immediately so a
    // stale profile can never flash while the new one is being fetched.
    setLoading(true);
    setError(null);
    setEmployeeData(null);
    setServiceRecords(null);
    setSuspensionHistory([]);
    setHistoricalInfo(null);
    setHistoricalLoaded(false);

    try {
      // Export auto-fill values (Settings → Auto Fill) must be known before
      // the export details are built, so the modals open pre-filled.
      await loadExportDefaults();
      const data = await getEmployeeById(id);
      if (isStale()) return;

      // The API attaches the latest ACTIVE suspension (as an array) to the
      // employee row; the full history (including soft-removed records)
      // comes from the dedicated endpoint.
      setEmployeeData({ ...data, suspension: data.suspension || [] });

      // Archived/trashed records load independently of the active list. The
      // historical endpoint contributes the banner metadata and the
      // comparison with current plantilla occupancy.
      if (data.archived_at || data.trashed_at || data.deleted_at) {
        setHistoricalLoaded(false);
        try {
          const historical = await getEmployeeHistoricalRecord(id);
          if (isStale()) return;
          setHistoricalInfo(historical);
        } catch {
          if (isStale()) return;
          // The profile still opens; the banner and comparison degrade to
          // "unavailable" rather than inventing values.
          setHistoricalInfo(null);
        } finally {
          if (!isStale()) setHistoricalLoaded(true);
        }
      } else {
        setHistoricalInfo(null);
        setHistoricalLoaded(true);
      }

      // The Service Record form's personal fields follow the saved record;
      // edits to the certification block are kept.
      setServiceRecordDetails((previous) => ({
        ...createServiceRecordDetails(data),
        ...(previous || {}),
        familyName: data.last_name || "",
        givenName: data.first_name || "",
        middleName: data.middle_name || "",
        dateOfBirth: data.date_of_birth ? data.date_of_birth.substring(0, 10) : "",
        placeOfBirth: data.birthplace || "",
      }));

      let historyRows = [];
      try {
        const rows = await getSuspensions(id);
        if (isStale()) return;
        historyRows = normalizeSuspensionHistory(rows);
      } catch {
        if (isStale()) return;
        historyRows = normalizeSuspensionHistory(data.suspension);
        showError("Could not load suspension records. Please try again.", {
          key: "suspension-history",
        });
      }
      if (isStale()) return;
      setSuspensionHistory(historyRows);

        // -----------------------------------------
        // PERSONAL INFORMATION
        // -----------------------------------------

        setPersonalData({
          first_name: data.first_name || "",

          middle_name: data.middle_name || "",

          last_name: data.last_name || "",

          suffix_name: data.suffix_name || "",

          sex: data.sex || "",

          date_of_birth: data.date_of_birth
            ? data.date_of_birth.substring(0, 10)
            : "",

          birthplace: data.birthplace || "",

          civil_status_code: data.civil_status_code || "",

          maiden_first_name: data.maiden_first_name || "",

          maiden_middle_name: data.maiden_middle_name || "",

          maiden_last_name: data.maiden_last_name || "",

          citizenship_code: data.citizenship_code || "",

          tin: data.tin || "",

          eligibility: data.eligibility || "",
        });

        // One mapper for every detail row: the Plantilla card and the
        // promotion baseline always read the same fresh assignment.
        setPlantillaData(plantillaFromEmployee(data));

        // -----------------------------------------
        // CONTACT INFORMATION
        // -----------------------------------------

        setContactData({
          email_address: data.email_address || "",

          mobile_number: data.mobile_number || "",

          residential_address: data.residential_address || "",
        });

        // -----------------------------------------
        // SUSPENSION INFORMATION
        // -----------------------------------------
        // The edit form mirrors the latest active record (or stays empty
        // when none exists); the history list shows every record. Derive
        // from the fresh rows — suspensionHistory state is stale in this
        // closure (and the effect must not depend on it).

        // Suspension state is managed by applySuspensionState during refreshes.
      } catch (err) {
        if (isStale()) return;
        setError(err);
      } finally {
        if (!isStale()) setLoading(false);
      }
  },
  [id]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadEmployeeData();
  }, [loadEmployeeData]);

  // Applies one employee detail row to every view that reads it. The
  // Plantilla draft is rebuilt in full (not just Step) from the same row, so
  // a promotion can never mix the new appointment with the old assignment.
  const applyEmployeeDetail = useCallback((data) => {
    if (!data) return;
    setEmployeeData({ ...data, suspension: data.suspension || [] });
    setPlantillaData(plantillaFromEmployee(data));
  }, []);

  // The single post-mutation profile refresh: one request, applied only when
  // it is still the newest detail response.
  const refreshEmployeeDetail = useCallback(async () => {
    const seq = ++detailSeqRef.current;
    const [data, suspensionRows] = await Promise.all([
      getEmployeeById(id),
      getSuspensions(id).catch(() => {
        showError("Could not refresh suspension records. Please try again.", {
          key: "suspension-history",
        });
        return null;
      }),
    ]);
    if (seq !== detailSeqRef.current) return null;
    applyEmployeeDetail(data);
    if (Array.isArray(suspensionRows)) {
      setSuspensionHistory(suspensionRows.filter(Boolean));
    }
    return data;
  }, [id, applyEmployeeDetail]);

  // Employee/leave events re-fetch this detail view without a page reload.
  useRegisterRefresh("employee-detail", useCallback(() => setRefreshKey((n) => n + 1), []));

  // =========================================================
  // LOAD SERVICE RECORDS
  // =========================================================
  // Original Appointment / Last Promotion are computed from the actual
  // service-record rows, so load that history alongside the employee and
  // refresh it whenever a record changes (promote, add, or delete).

  useEffect(() => {
    let cancelled = false;

    getServiceRecordHistory(id)
      .then((records) => {
        if (!cancelled) setServiceRecords(Array.isArray(records) ? records : []);
      })
      .catch(() => {
        if (!cancelled) setServiceRecords([]);
      });

    return () => {
      cancelled = true;
    };
  }, [id, refreshKey]);

  // The Leave Records export needs every year, so it requests the ledger
  // without a year filter and lets the export sort oldest to newest.
  useEffect(() => {
    if (exportTarget !== "leave") return undefined;

    let cancelled = false;
    fetchLeaveRecords()
      .then((records) => {
        if (!cancelled) setLeaveRecords(records);
      })
      .catch((error) => {
        console.error("Failed to load leave records for export:", error);
        if (!cancelled) {
          setLeaveRecords([]);
          showError("Could not load the leave records for export.", {
            key: "export",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [exportTarget, fetchLeaveRecords]);

  // Any service-record change (promote, add, edit, delete) can move the
  // employee's CURRENT appointment details (item number, position, salary
  // grade, step, status, place, operating unit — all read from the employee
  // row), so the profile is re-fetched with the history. refreshKey starts at
  // 0 and only grows, so the initial mount is skipped: that load happens in
  // loadEmployeeData above. A promotion that already awaited the fresh row
  // marks the bump as consumed so the same change is not fetched twice.
  useEffect(() => {
    if (refreshKey === 0) return undefined;

    if (detailAlreadyFreshRef.current) {
      detailAlreadyFreshRef.current = false;
      return undefined;
    }

    refreshEmployeeDetail().catch(() => {
      // Non-critical sync — keep showing the last values on failure.
    });

    return undefined;
  }, [id, refreshKey, refreshEmployeeDetail]);

  // Switching employees must never carry the previous employee's draft
  // or dialog state into the new profile.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate cross-route reset keyed by employee id
    setCertificateValues(null);
    // Suspension tab reset...
    setEditingSuspension(null);
    setShowSuspensionForm(false);
    setShowSuspensionDeleteConfirm(false);
    setSuspensionRemovalReason("");
  }, [id]);

  // Applies a suspension history (latest-first rows from the API) to the
  // profile's state. The history keeps every row (including soft-removed and
  // service-record-derived ones); the edit form's draft mirrors the latest
  // *editable* active record only — derived rows (no suspension_id) come
  // from service history and cannot be edited from this module.
  const applySuspensionState = (history) => {
    setSuspensionHistory(history);
    const latestActive = history.find((row) => !row.removed_at && row.suspension_id) || null;
    setEmployeeData((previous) =>
      previous ? { ...previous, suspension: latestActive ? [latestActive] : [] } : previous,
    );
  };

  const refreshSuspensions = async () => {
    const rows = await getSuspensions(id);
    applySuspensionState(normalizeSuspensionHistory(rows));
    // The Service Record table reads the suspension's status through this same
    // data and fetches on refreshKey — bump it so a deletion made from the
    // Suspension tab never leaves a stale status/entry behind on that tab.
    setRefreshKey((k) => k + 1);
  };

  // Soft-remove: the latest active record is stamped removed_at in the DB
  // and stays visible in the Suspension History table (Served or Lifted).
  // The same backend transaction deletes the suspension's Service Record
  // entry, so a reason is required and both views are refreshed afterwards.
  const confirmRemoveSuspension = async () => {
    const reason = (suspensionRemovalReason || "").trim();
    if (!reason) {
      showError("A removal reason is required to remove a suspension.", {
        key: "suspension",
      });
      return;
    }

    setShowSuspensionDeleteConfirm(false);
    setSuspensionRemovalReason("");

    const latestActive = suspensionHistory.find(
      (row) => !row.removed_at && row.suspension_id,
    );
    if (!latestActive) {
      applySuspensionState(suspensionHistory);
      return;
    }

    let removed = false;
    try {
      await removeSuspension(id, latestActive.suspension_id, reason);
      removed = true;
      await refreshSuspensions();
      // The Service Record tab and the profile summaries read from
      // refreshKey-driven fetches — bump it so the removed entry
      // disappears everywhere immediately (no stale "Active" badge).
      setRefreshKey((k) => k + 1);
      showSuccess("Suspension removed successfully.", { key: "suspension" });
    } catch {
      if (removed) {
        showWarning("Suspension was removed, but the profile could not be refreshed.", {
          key: "suspension",
        });
      } else {
        showError("Could not remove the suspension. Please try again.", {
          key: "suspension",
        });
      }
    }
  };

  // =========================================================
  // SUSPENSION ADD / UPDATE (DB-backed)
  // Editing updates the latest record when one exists, or creates a
  // new record when the employee has none. Client-side checks mirror
  // the backend validators; the server response re-syncs the history.
  // =========================================================

  const suspensionSubmitInFlightRef = useRef(false);

  const handleSuspensionFormSubmit = async (data) => {
    if (suspensionSubmitInFlightRef.current) return;
    suspensionSubmitInFlightRef.current = true;
    try {
      // An Edit action supplies its own row; the header button keeps the
      // existing "current suspension" behaviour when one is active.
      const target =
        editingSuspension ||
        suspensionHistory.find((row) => !row.removed_at && row.suspension_id);

      const payload = {
        suspension_start: data.start_date,
        suspension_end: data.end_date || null,
        remarks: data.remarks || null,
      };

      // The idempotency key belongs to the modal's Add session; the backend
      // caches the created record against it, so retrying a submit that
      // actually succeeded (for example after a timeout) can never add a
      // second suspension row.
      const response = target?.suspension_id
        ? await updateSuspension(id, target.suspension_id, payload)
        : await createSuspension(id, {
            ...payload,
            idempotencyKey: data.idempotencyKey || undefined,
          });
      const saved = response?.suspension || null;

      // Update local history from the saved record instead of refetching
      // the whole suspension ledger after every save.
      if (saved) {
        const savedRow = {
          suspension_id: saved.suspension_id ?? null,
          personnel_id: Number(id),
          start_date: saved.start_date || null,
          end_date: saved.end_date || null,
          remarks: saved.remarks || null,
          removed_at: saved.removed_at || null,
          status: saved.status || null,
          removed_on: saved.removed_on || null,
          created_at: saved.created_at || null,
          service_record_id: saved.service_record_id ?? null,
          mirror_created: saved.mirror_created ?? 0,
        };
        let nextHistory = [...suspensionHistory];
        if (savedRow.suspension_id) {
          const existingIndex = target?.suspension_id
            ? nextHistory.findIndex((row) => row.suspension_id === target.suspension_id)
            : -1;
          if (existingIndex >= 0) {
            nextHistory[existingIndex] = savedRow;
          } else {
            nextHistory.unshift(savedRow);
          }
        }
        applySuspensionState(nextHistory);
      }

      setRefreshKey((k) => k + 1);
      showSuccess(
        target?.suspension_id
          ? "Suspension record updated successfully."
          : "Suspension record added successfully.",
        { key: "suspension" },
      );
    } finally {
      suspensionSubmitInFlightRef.current = false;
    }
  };

  const handleRemoveSuspensionFormSubmit = async (data) => {
    const targetId = data.suspensionId || activeSuspension?.suspension_id;
    if (!targetId) {
      throw new Error("No active suspension to remove.");
    }
    await removeSuspension(
      id,
      targetId,
      data.reason || data.remarks || "",
      data.action,
      data.removalDate || "",
    );
    const rows = await getSuspensions(id);
    applySuspensionState(normalizeSuspensionHistory(rows));
    setRefreshKey((k) => k + 1);
    showSuccess("Suspension removed successfully.", { key: "suspension" });
  };

  // =========================================================
  // PER-BOX BATCH EDITING
  // One info box at a time can be edited; the box's draft holds
  // all of its editable fields so they save/cancel together.
  // =========================================================
  const [editingBox, setEditingBox] = useState(null); // 'personal' | 'contact' | null
  const [savingBox, setSavingBox] = useState(false);
  const canEditEmployee = usePermission("employees", "edit");
  const [personalDraft, setPersonalDraft] = useState(null);
  // Per-field messages shown beneath the Personal Information controls.
  const [personalErrors, setPersonalErrors] = useState({});
  const [maidenFirstNameTouched, setMaidenFirstNameTouched] = useState(false);
  const [contactDraft, setContactDraft] = useState(null);
  const [contactErrors, setContactErrors] = useState({});
  const [pendingBoxEdit, setPendingBoxEdit] = useState(null); // box waiting for discard confirmation
  const [showBoxDiscardDialog, setShowBoxDiscardDialog] = useState(false);

  // Reset per-box editing state when switching employees (state declared above).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate cross-route reset keyed by employee id
    setEditingBox(null);
    setSavingBox(false);
    setPersonalDraft(null);
    setPersonalErrors({});
    setContactDraft(null);
    setContactErrors({});
    setShowBoxDiscardDialog(false);
    setPendingBoxEdit(null);
  }, [id]);


  const isBoxEditing = (box) => editingBox === box;

  const hasUnsavedBoxChanges = () => {
    if (editingBox === "personal" && personalDraft) {
      return (
        JSON.stringify(personalDraft) !==
        JSON.stringify({
          first_name: personalData.first_name || "",
          middle_name: personalData.middle_name || "",
          last_name: personalData.last_name || "",
          suffix_name: personalData.suffix_name || "",
          sex: personalData.sex || "",
          date_of_birth: personalData.date_of_birth || "",
          birthplace: personalData.birthplace || "",
          civil_status_code: personalData.civil_status_code || "",
          maiden_first_name: personalData.maiden_first_name || "",
          maiden_middle_name: personalData.maiden_middle_name || "",
          maiden_last_name: personalData.maiden_last_name || "",
          citizenship_code: personalData.citizenship_code || "",
          tin: personalData.tin || "",
          eligibility: personalData.eligibility || "",
        })
      );
    }
    if (editingBox === "contact" && contactDraft) {
      return (
        JSON.stringify(contactDraft) !==
        JSON.stringify({
          email_address: contactData.email_address || "",
          mobile_number: contactData.mobile_number || "",
          residential_address: contactData.residential_address || "",
        })
      );
    }
    return false;
  };

  const startBoxEdit = (box) => {
    setPersonalErrors({});
    if (box === "personal") {
      setPersonalDraft({
        first_name: personalData.first_name || "",
        middle_name: personalData.middle_name || "",
        last_name: personalData.last_name || "",
        suffix_name: personalData.suffix_name || "",
        sex: personalData.sex || "",
        date_of_birth: personalData.date_of_birth || "",
        birthplace: personalData.birthplace || "",
        civil_status_code: personalData.civil_status_code || "",
        maiden_first_name: personalData.maiden_first_name || (personalData.sex === "Female" && personalData.civil_status_code === "Married" ? personalData.first_name || "" : ""),
        maiden_middle_name: personalData.maiden_middle_name || "",
        maiden_last_name: personalData.maiden_last_name || "",
        citizenship_code: personalData.citizenship_code || "",
        tin: personalData.tin || "",
        eligibility: personalData.eligibility || "",
      });
      setMaidenFirstNameTouched(
        !!personalData.maiden_first_name &&
          personalData.maiden_first_name !== personalData.first_name,
      );
    } else if (box === "contact") {
      setContactDraft({
        email_address: contactData.email_address || "",
        mobile_number: contactData.mobile_number || "",
        residential_address: contactData.residential_address || "",
      });
    }
    setEditingBox(box);
  };

  const handleBoxEdit = (box) => {
    const historical = !!(
      employeeData?.archived_at ||
      employeeData?.trashed_at ||
      employeeData?.deleted_at
    );
    if (historical) return;
    if (editingBox && editingBox !== box && hasUnsavedBoxChanges()) {
      setPendingBoxEdit(box);
      setShowBoxDiscardDialog(true);
      return;
    }
    // discard any in-progress other box without prompt if no changes
    if (editingBox && editingBox !== box) {
      setEditingBox(null);
      setPersonalDraft(null);
      setContactDraft(null);
    }
    startBoxEdit(box);
  };

  const handleBoxCancel = () => {
    setEditingBox(null);
    setPersonalDraft(null);
    setPersonalErrors({});
    setMaidenFirstNameTouched(false);
    setContactDraft(null);
    setContactErrors({});
  };

  // One draft update + clearing that field's message as soon as it changes.
  const updatePersonalField = (field, value) => {
    setPersonalDraft((previous) => {
      if (!previous) return previous;
      let next = { ...previous, [field]: value };
      if (field === "first_name") {
        next = { ...next, maiden_first_name: value };
      }
      if (next.sex === "Female" && next.civil_status_code === "Married") {
        next = { ...next, maiden_first_name: next.first_name };
      }
      return next;
    });
    if (field === "maiden_first_name") setMaidenFirstNameTouched(true);
    setPersonalErrors((previous) =>
      previous[field] ? { ...previous, [field]: "" } : previous,
    );
  };

  const updateContactField = (field, value) => {
    setContactDraft((previous) =>
      previous ? { ...previous, [field]: value } : previous,
    );
    setContactErrors((previous) =>
      previous[field] ? { ...previous, [field]: "" } : previous,
    );
  };

  const handleBoxSave = async (box) => {
    if (savingBox) return;
    if (box === "personal" && personalDraft) {
      // Same rule as before (first + last name required), now surfaced under
      // the offending inputs instead of only in a toast.
      const fieldErrors = {};
      if (!personalDraft.first_name?.trim()) {
        fieldErrors.first_name = "First name is required.";
      }
      if (!personalDraft.last_name?.trim()) {
        fieldErrors.last_name = "Last name is required.";
      }
      if (Object.keys(fieldErrors).length) {
        setPersonalErrors(fieldErrors);
        showError("First name and last name are required.", { key: "employee-save" });
        return;
      }
    }
    setPersonalErrors({});
    setSavingBox(true);
    let saved = false;
    try {
      const editedValues =
        box === "personal"
          ? {
              first_name: personalDraft.first_name,
              middle_name: personalDraft.middle_name,
              last_name: personalDraft.last_name,
              suffix_name: personalDraft.suffix_name,
              sex: personalDraft.sex,
              date_of_birth: personalDraft.date_of_birth,
              birthplace: personalDraft.birthplace,
              civil_status_code: personalDraft.civil_status_code,
              maiden_first_name: personalDraft.maiden_first_name,
              maiden_middle_name: personalDraft.maiden_middle_name,
              maiden_last_name: personalDraft.maiden_last_name,
              citizenship_code: personalDraft.citizenship_code,
              tin: normalizeTin(personalDraft.tin),
              eligibility: personalDraft.eligibility,
            }
          : {
              email_address: contactDraft.email_address,
              mobile_number: normalizeMobileNumber(contactDraft.mobile_number),
              residential_address: contactDraft.residential_address,
            };

      // Backend PUT overwrites every column from the body, so send the
      // full record with the edited box's fields overridden.
      const payload = upperTextFields({
        ...personalData,
        ...contactData,
        ...editedValues,
      });

      await editEmployee(id, payload);
      saved = true;

      const refreshed = await getEmployeeById(id);
      setEmployeeData(refreshed);
      setPlantillaData(plantillaFromEmployee(refreshed));
      try {
        const ledger = await getSuspensions(id);
        setSuspensionHistory(normalizeSuspensionHistory(ledger));
      } catch {
        // keep existing ledger
      }
      setPersonalData({
        first_name: refreshed.first_name || "",
        middle_name: refreshed.middle_name || "",
        last_name: refreshed.last_name || "",
        suffix_name: refreshed.suffix_name || "",
        sex: refreshed.sex || "",
        date_of_birth: refreshed.date_of_birth ? refreshed.date_of_birth.substring(0, 10) : "",
        birthplace: refreshed.birthplace || "",
        civil_status_code: refreshed.civil_status_code || "",
        maiden_first_name: refreshed.maiden_first_name || "",
        maiden_middle_name: refreshed.maiden_middle_name || "",
        maiden_last_name: refreshed.maiden_last_name || "",
        citizenship_code: refreshed.citizenship_code || "",
        tin: refreshed.tin || "",
        eligibility: refreshed.eligibility || "",
      });
      setContactData({
        email_address: refreshed.email_address || "",
        mobile_number: refreshed.mobile_number || "",
        residential_address: refreshed.residential_address || "",
      });
      setServiceRecordDetails((previous) => ({
        ...(previous || createServiceRecordDetails(refreshed)),
        familyName: refreshed.last_name || "",
        givenName: refreshed.first_name || "",
        middleName: refreshed.middle_name || "",
        dateOfBirth: refreshed.date_of_birth ? refreshed.date_of_birth.substring(0, 10) : "",
        placeOfBirth: refreshed.birthplace || "",
      }));

      setEditingBox(null);
      setPersonalDraft(null);
      setPersonalErrors({});
      setContactDraft(null);
      showSuccess("Employee information updated successfully.", { key: "employee-save" });
    } catch (err) {
      if (saved) {
        showWarning("Employee information was saved, but the profile could not be refreshed.", { key: "employee-save" });
      } else if (err.fields) {
        const fieldErrors =
          box === "personal" ? mapPersonalServerErrors(err.fields) : {};
        if (box === "personal") setPersonalErrors(fieldErrors);
        const firstField = Object.keys(fieldErrors)[0];
        const firstMessage = firstField ? `${firstField}: ${fieldErrors[firstField]}` : "";
        showError(`Could not update employee information: ${firstMessage || "Please try again."}`, { key: "employee-save" });
      } else {
        showError("Could not update employee information. Please try again.", { key: "employee-save" });
      }
    } finally {
      setSavingBox(false);
    }
  };

  const confirmDiscardBoxEdit = () => {
    const next = pendingBoxEdit;
    setShowBoxDiscardDialog(false);
    setPendingBoxEdit(null);
    setEditingBox(null);
    setPersonalDraft(null);
    setContactDraft(null);
    if (next) startBoxEdit(next);
  };

  const cancelDiscardBoxEdit = () => {
    setShowBoxDiscardDialog(false);
    setPendingBoxEdit(null);
  };

  // Full Name is one display row backed by three inputs
  // (last, first, middle) — edited and saved together.
  // =========================================================
  // DELETE EMPLOYEE
  //
  // Mirrors the save-confirmation flow: clicking Delete opens
  // a ConfirmDialog first, the actual API call only fires once
  // the user confirms. On success we navigate back to the list
  // since this profile no longer has anything to show; on
  // failure we reset so the user can retry.
  // =========================================================

  const handleDelete = () => {
    if (suspensionRestrictionActive) return;
    setShowDeleteConfirm(true);
  };

  const confirmDelete = async () => {
    if (suspensionRestrictionActive) return;
    setDeletingEmployee(true);

    try {
      // Delete now sends the record to the Trash Bin (restore from there).
      await deleteEmployee(id);

      // Close the delete confirmation, then report and leave the profile —
      // the toast lives above the routes, so it survives the navigation.
      setShowDeleteConfirm(false);

      showSuccess("Employee moved to the Trash Bin.", { key: "employee-delete" });
      navigate(listReturnTo);
    } catch {
      showError("Could not move the employee to the Trash Bin. Please try again.", {
        key: "employee-delete",
      });

      setDeletingEmployee(false);

      setShowDeleteConfirm(false);
    }
  };

  const handleArchive = () => {
    if (suspensionRestrictionActive) return;
    setArchiveError(null);
    setShowArchiveConfirm(true);
  };

  const confirmArchive = async () => {
    if (suspensionRestrictionActive) return;
    // Ignore extra clicks while the request is in flight.
    if (deletingEmployee) return;
    setDeletingEmployee(true);

    try {
      await archiveEmployee(id);

      // Archive is a server-side state change — the record stays in the
      // database, can be restored from the Archive page, and service history,
      // promotion history, and audit logs are fully preserved.
      setShowArchiveConfirm(false);

      showSuccess("Employee moved to the Archive.", {
        key: "employee-archive",
      });
      navigate(listReturnTo);
    } catch (err) {
      // Display the failure inside the confirm dialog (no browser-native
      // popups) and keep it open so the user can retry. No browser-native
      // popups; the whole-page error state is reserved for load failures.
      setArchiveError(`Failed to archive employee: ${err.message}`);
      setDeletingEmployee(false);
    }
  };

  // =========================================================
  // PROMOTION SUCCESS
  // =========================================================

  const handlePromotion = (promotionData) => {
    if (suspensionRestrictionActive) return;
    setPendingPromotionData(promotionData);
    setPromotionError(null);
    setShowPromoteConfirm(true);
  };

  const confirmPromotion = async () => {
    if (suspensionRestrictionActive) return;
    setPromoting(true);
    setPromotionError(null);
    try {
      await appendServiceRecord(id, {
        employmentStatusName: pendingPromotionData.employmentStatus,
        // Salary is only sent when the user entered a new amount — a new
        // promotion means new salary values. If left blank, the salary
        // carries over from the open service record on the backend.
        salary: pendingPromotionData.salary || undefined,
        dateFrom: pendingPromotionData.promotionDate,
        plantillaId: pendingPromotionData.plantillaId || undefined,
        step: pendingPromotionData.step,
      });

      setShowPromoteConfirm(false);
      setShowPromoteForm(false);

      // Read the saved row once, right now, and apply it before announcing
      // success: the header's Plantilla Item Number, the Position Title,
      // Salary Grade and Step all come from this row. A failed refresh keeps
      // the previous values but never blocks the saved promotion.
      let detailRefreshed = true;
      try {
        await refreshEmployeeDetail();
      } catch {
        detailRefreshed = false;
      }

      // The service-record history and both tables read from refreshKey-driven
      // fetches, so bump it for them. When the detail row was already applied
      // above, the refreshKey effect consumes the flag and skips its own
      // duplicate GET for this same change.
      detailAlreadyFreshRef.current = detailRefreshed;
      setRefreshKey((k) => k + 1);

      if (!detailRefreshed) {
        showWarning(
          "Promotion was saved, but the profile could not be refreshed. Reload the page to see the new assignment.",
          { key: "promotion-refresh" },
        );
      }

      showSuccess(
        pendingPromotionData.isSamePosition
          ? "Step increment recorded successfully."
          : "Promotion recorded successfully.",
        { key: "promotion" },
      );
    } catch (err) {
      setPromotionError(err.message);
    } finally {
      setPromoting(false);
    }
  };

  // Builds the PDF the preview modal shows — the very document the PDF
  // download produces, only not saved to disk. Declared before the
  // loading/error returns so the hook order never changes.
  const buildExportPreviewPdf = useCallback(async () => {
    if (exportTarget === "all") {
      return exportEmployeeProfileAllDataPDF(
        employeeData,
        {
          serviceRecords: serviceRecords || [],
          suspensions: suspensionHistory,
          leaveRecords: leaveRecords || [],
        },
        { save: false, details: serviceRecordDetails, leaveDetails: leaveRecordDetails },
      );
    }

    if (exportTarget === "history") {
      // The history fetch may still be in flight (serviceRecords is null).
      // The preview must render the blank form; the final download path is
      // deliberately untouched.
      return exportEmployeeServiceRecordsPDF(employeeData, serviceRecords || [], {
        save: false,
        details: serviceRecordDetails,
      });
    }

    if (exportTarget === "leave") {
      const records = leaveRecords || [];
      if (
        leaveExportYear !== "all" &&
        leaveRecordsForYear(records, leaveExportYear).length === 0
      ) {
        return {
          empty: true,
          message: `This employee has no leave records for ${leaveExportYear}. Pick another year or All years.`,
        };
      }
      return exportEmployeeLeaveRecordsPDF(employeeData, records, {
        save: false,
        details: leaveRecordDetails,
        year: leaveExportYear,
      });
    }

    if (exportTarget === "suspension") {
      return exportEmployeeSuspensionRecordsPDF(employeeData, suspensionHistory, {
        save: false,
      });
    }

    return exportEmployeePersonalPDF(employeeData, { save: false });
  }, [
    exportTarget,
    employeeData,
    serviceRecords,
    leaveRecords,
    leaveRecordDetails,
    leaveExportYear,
    suspensionHistory,
    serviceRecordDetails,
  ]);

  // The XLSX preview — the very workbook the XLSX file is written from
  // (the Service Record one is built from the official template and
  // read back, so the preview shows the workbook's own cells).
  const buildExportPreviewXlsx = useCallback(async () => {
    if (exportTarget === "all") {
      return profileAllDataXlsxPreview(employeeData, {
        serviceRecords: serviceRecords || [],
        suspensions: suspensionHistory,
        leaveRecords: leaveRecords || [],
        details: serviceRecordDetails,
        leaveDetails: leaveRecordDetails,
      });
    }

    if (exportTarget === "history") {
      return buildServiceRecordXLSXPreview(employeeData, serviceRecords, {
        details: serviceRecordDetails,
      });
    }

    if (exportTarget === "leave") {
      const records = leaveRecords || [];
      if (
        leaveExportYear !== "all" &&
        leaveRecordsForYear(records, leaveExportYear).length === 0
      ) {
        return {
          empty: true,
          message: `This employee has no leave records for ${leaveExportYear}. Pick another year or All years.`,
        };
      }
      return buildLeaveRecordXLSXPreview(employeeData, records, {
        details: leaveRecordDetails,
        year: leaveExportYear,
      });
    }

    // The suspensions have no XLSX export.
    if (exportTarget === "suspension") {
      return null;
    }

    return personalXlsxPreview(employeeData);
  }, [
    exportTarget,
    employeeData,
    serviceRecords,
    leaveRecords,
    leaveRecordDetails,
    leaveExportYear,
    suspensionHistory,
    serviceRecordDetails,
  ]);

  // =========================================================
  // LOADING
  // =========================================================

  if (loading) {
    const loadingEmployee = {
      firstName: "",
      middleName: "",
      lastName: "",
      fullName: "",
      position: "",
      plantillaNo: "",
    };

    return (
      <div className="employee-profile">
        <ProfileHeader
          backToEmployees={() => navigate(listReturnTo || "/employees")}
          backLabel="Back to Employees"
          historical={false}
          employee={loadingEmployee}
          onGenerateCertificate={() => {}}
          onPromote={() => {}}
          onStepIncrement={() => {}}
          onDelete={() => {}}
          onArchive={() => {}}
          onOpenExport={() => {}}
          actionsDisabled
          promoteDisabled
        />
        <ProfileTabs activeTab={activeTab} setActiveTab={setActiveTab} />
        <div
          className="personal-info-content profile-loading-content"
          style={{ minHeight: 320, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <PageLoader message="Loading employee profile..." />
        </div>
      </div>
    );
  }

  // =========================================================
  // ERROR / NOT FOUND
  // =========================================================

  if (error || !employeeData) {
    // The employee doesn't exist (or was deleted) — render the
    // app's 404 page instead of a bare error message.
    if (error?.status === 404) {
      return <NotFound backTo={listReturnTo} backLabel="Back to Employees" />;
    }

    return (
      <div className="employee-profile profile-error-state">
        <button
          type="button"
          onClick={() => navigate(listReturnTo || "/employees")}
          className="profile-back-tab profile-error-back-tab"
        >
          <ArrowLeft size={14} />
          <span>Back to Employees</span>
        </button>

        <div style={{ padding: 24 }}>
          {error ? (
            <>
              <LoadStateMessage
                variant="error"
                title="Couldn't load employee profile"
                detail={error}
              />
              <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
                <button type="button" onClick={() => loadEmployeeData()}>
                  Retry
                </button>
              </div>
            </>
          ) : (
            <p
              style={{
                padding: 24,
                color: "var(--text-muted)",
                textAlign: "center",
              }}
            >
              Employee not found.
            </p>
          )}
        </div>
      </div>
    );
  }

  // =========================================================
  // FULL NAME
  // =========================================================

  const fullName = toUpperName(formatEmployeeName(personalData));

  const formatDateValue = (value) => {
    if (!value) {
      return <NotSpecified />;
    }

    const formatted = formatDisplayDate(value);

    return formatted || value;
  };

  // The TIN is shown in the app's standard format (digits in groups of
  // three) - the same utility the input fields use.
  const formatTin = (value) => {
    if (!value) return <NotSpecified />;
    return formatTinDisplay(value);
  };

  // =========================================================
  // EMPLOYEE OBJECT
  // =========================================================

  const appointmentSummary = getAppointmentSummary(serviceRecords);

  // Promotion baseline: the still-open service record (current appointment),
  // falling back to the newest record when none is open. Mirrors the backend
  // so an employee whose only record is a closed historical entry can still be
  // promoted. Null only when the employee has no service records at all — the
  // case in which the Promote / Step Increment buttons are disabled.
  const promotionBaseline =
    serviceRecords && serviceRecords.length
      ? serviceRecords.find((record) => !record.date_to) ||
        serviceRecords[serviceRecords.length - 1]
      : null;

  // Earliest date the Promote form may use: the current appointment's start,
  // or the day after a closed record ended (so the new period can't overlap
  // it). Mirrors the backend's date validation.
  const minPromotionDate = (() => {
    if (!promotionBaseline) return "";
    if (!promotionBaseline.date_to) {
      return promotionBaseline.date_from?.slice(0, 10) || "";
    }
    const next = new Date(`${String(promotionBaseline.date_to).slice(0, 10)}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return Number.isNaN(next.getTime()) ? "" : next.toISOString().slice(0, 10);
  })();

  const employee = {
    id: employeeData.employee_id,

    fullName,

    firstName: toUpperName(personalData.first_name),

    middleName: toUpperName(personalData.middle_name),

    lastName: toUpperName(personalData.last_name),

    suffixName: formatSuffix(personalData.suffix_name),

    initials: `${(personalData.first_name || "").trim()[0] || ""}${(personalData.last_name || "").trim()[0] || ""}`.toUpperCase(),

    employeeNo: employeeData.plantilla_item_no,

    position: employeeData.position_title,

    office: employeeData.operating_unit_name,

    salaryGrade: employeeData.salary_grade,

    step: employeeData?.step ?? plantillaData.step,

    plantillaNo: employeeData.plantilla_item_no,

    plantillaId: employeeData.plantilla_id ?? null,

    status: employeeData.employment_status_name,

    sex: personalData.sex,

    birthDate: personalData.date_of_birth
      ? formatDisplayDate(personalData.date_of_birth) || personalData.date_of_birth
      : <NotSpecified />,

    birthplace: employeeData.birthplace || <NotSpecified />,

    civilStatus: personalData.civil_status_code || <NotSpecified />,

    citizenship: personalData.citizenship_code || <NotSpecified />,

    tin: formatTin(employeeData.tin),

    originalAppointment:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={appointmentSummary.originalAppointment} />,

    lastPromotion:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={appointmentSummary.lastPromotion} />,

    appointmentStatus:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={getEmploymentStatusDisplay(
            employeeData.employment_status_name,
            appointmentSummary.hasServiceRecords,
          )} />,

    level: employeeData.position_level_name,

    type: employeeData.area_type_name,

    operatingUnit: employeeData.operating_unit_name,

    assignment:
      employeeData.place_name ||
      plantillaItems.find(
        (item) => String(item.plantilla_id) === String(plantillaData.plantillaId),
      )?.plantilla_place_name ||
      plantillaData.placeOfAssignment,

    attribution: employeeData.p_pa_attribute,

    email: contactData.email_address || <NotSpecified />,

    contact: contactData.mobile_number
      ? formatMobileDisplay(contactData.mobile_number)
      : <NotSpecified />,

    address: contactData.residential_address || <NotSpecified />,

    eligibility: personalData.eligibility || <NotSpecified />,
  };

  // =========================================================
  // EXPORTS (per document picked in the Export dropdown)
  // =========================================================

  // The export handlers return their promise — the preview modal awaits
  // it, so the download is finished before the modal closes.
  const handleExportAllPDF = async () => {
    const blob = await exportEmployeeProfileAllDataPDF(
      employeeData,
      {
        serviceRecords: serviceRecords || [],
        suspensions: suspensionHistory,
        leaveRecords: leaveRecords || [],
      },
      { details: serviceRecordDetails, leaveDetails: leaveRecordDetails },
    );
    if (!blob) return null;

    return blob;
  };

  const handleExportAllXLSX = async () => {
    const result = await exportEmployeeProfileXLSX(employeeData, {
      serviceRecords: serviceRecords || [],
      suspensions: suspensionHistory,
      leaveRecords: leaveRecords || [],
      details: serviceRecordDetails,
      leaveDetails: leaveRecordDetails,
    });

    if (!result) return null;

    return result;
  };

  const handleExportPersonalPDF = async () => {
    const blob = await exportEmployeePersonalPDF(employeeData);
    if (!blob) return null;

    return blob;
  };
  
  // Opens the certificate modal with the employee's values pre-filled —
  // every field stays editable in the modal; the profile itself never
  // changes from what the HR officer types there.
  const handleGenerateCertificate = async () => {
    if (!employeeData) {
      showError("Employee data is not available.", { key: "certificate" });
      return;
    }

    if (suspensionRestrictionActive) {
      showError("Action unavailable: This employee is currently under suspension.", {
        key: "certificate",
      });
      return;
    }

    // Archived and trashed records are historical and read-only, so neither
    // can generate a certificate. The header hides the button; this guard also
    // keeps the handler itself unavailable.
    if (employeeData.archived_at || employeeData.trashed_at || employeeData.deleted_at) return;

    await loadExportDefaults();
    setCertificateValues({
      // Civil title defaults from the stored sex value ("Male"/"Female" are
      // the backend's only accepted options); still editable in the modal.
      namePrefix: personalData.sex === "Male" ? "Mr." : "Ms.",

      fullName,

      // Verify each source against the actual database fields.
      position:
        plantillaData.positionTitle ||
        employeeData.position_title ||
        "",

      salaryGrade:
        plantillaData.salaryGrade ||
        employeeData.salary_grade ||
        "",

      // Basic Salary is never prefilled from the database — HR enters
      // the amount shown on the certificate (blank prints nothing).
      basicSalary: "",

      // Certificate defaults per the COE spec; both editable in the modal.
      // PERA stores only the plain amount — the "Php " prefix is added when
      // the certificate renders (withPhp), exactly like Basic Salary, so the
      // input never shows "Php".
      rata: "-",
      pera: "2,000",

      employmentStatus:
        employeeData.employment_status_name || "",

      // Earliest service-record start → end of employment; "Present"
      // follows the app's existing open-record wording.
      employmentPeriod: (() => {
        if (!serviceRecords?.length) return "";
        const start = formatDisplayDate(serviceRecords[0]?.date_from);
        const current =
          serviceRecords.find((record) => !record.date_to) ||
          serviceRecords[serviceRecords.length - 1];
        const end = current?.date_to
          ? formatDisplayDate(current.date_to)
          : "Present";
        return start && end ? `${start} to ${end}` : "";
      })(),

      // Dedicated surname column — compound surnames like "Dela Rosa"
      // stay intact (no whitespace splitting).
      requester: toUpperName(personalData.last_name),

      issuedDate: new Date().toLocaleDateString("en-CA"),

      // Signatory defaults come from Settings → Auto Fill; editable in the
      // modal and never hardcoded inside the PDF renderer.
      signatoryName: getExportDefaults().certificateSignatoryName,
      signatoryPosition: getExportDefaults().certificateSignatoryPosition,
    });
  };

  const handleExportPersonalXLSX = async () => {
    const result = await exportEmployeePersonalXLSX(employeeData);
    if (!result) return null;

    return result;
  };

  const handleExportServicePDF = async () => {
    const blob = await exportEmployeeServiceRecordsPDF(employeeData, serviceRecords || [], {
      details: serviceRecordDetails,
    });
    if (!blob) return null;

    return blob;
  };

  const handleExportServiceXLSX = async () => {
    const result = await exportEmployeeServiceRecordsXLSX(
      employeeData,
      serviceRecords || [],
      { details: serviceRecordDetails },
    );
    if (!result) return null;

    return result;
  };

  const handleExportLeavePDF = async () => {
    const records = leaveRecords ?? (await fetchLeaveRecords());
    if (
      leaveExportYear !== "all" &&
      leaveRecordsForYear(records, leaveExportYear).length === 0
    ) {
      showError(`This employee has no leave records for ${leaveExportYear}.`, {
        key: "export",
      });
      return null;
    }
    const blob = await exportEmployeeLeaveRecordsPDF(employeeData, records, {
      details: leaveRecordDetails,
      year: leaveExportYear,
    });
    if (!blob) return null;

    return blob;
  };

  const handleExportLeaveXLSX = async () => {
    const records = leaveRecords ?? (await fetchLeaveRecords());
    if (
      leaveExportYear !== "all" &&
      leaveRecordsForYear(records, leaveExportYear).length === 0
    ) {
      showError(`This employee has no leave records for ${leaveExportYear}.`, {
        key: "export",
      });
      return null;
    }
    const result = await exportEmployeeLeaveRecordsXLSX(employeeData, records, {
      details: leaveRecordDetails,
      year: leaveExportYear,
    });
    if (!result) return null;

    return result;
  };

  const handleExportSuspensionPDF = async () => {
    const blob = await exportEmployeeSuspensionRecordsPDF(
      employeeData,
      suspensionHistory,
    );
    if (!blob) return null;

    return blob;
  };

  // Download handler per format, per document — the preview modal calls
  // the one matching the format the user picked.
  const exportHandlers = {
    all: {
      pdf: handleExportAllPDF,
      xlsx: handleExportAllXLSX,
    },
    personal: {
      pdf: handleExportPersonalPDF,
      xlsx: handleExportPersonalXLSX,
    },
    history: {
      pdf: handleExportServicePDF,
      xlsx: handleExportServiceXLSX,
    },
    leave: {
      pdf: handleExportLeavePDF,
      xlsx: handleExportLeaveXLSX,
    },
    suspension: {
      pdf: handleExportSuspensionPDF,
    },
  };

  const exportOptions = exportTarget
    ? PROFILE_EXPORT_OPTIONS[exportTarget]
    : null;

  // =========================================================
  // HISTORICAL STATE
  // An archived/trashed record is viewable but never editable. The restore
  // action stays on the Archive / Trash Bin pages, where it is revalidated.
  // =========================================================

  const historicalState = employeeData.archived_at
    ? "archived"
    : employeeData.trashed_at || employeeData.deleted_at
      ? "trashed"
      : null;
  const isHistorical = Boolean(historicalState);
  const historicalBackTo =
    historicalState === "trashed" ? "/trash-bin" : historicalState === "archived" ? "/archive" : listReturnTo;
  const historicalBackLabel =
    historicalState === "trashed"
      ? "Back to Trash Bin"
      : historicalState === "archived"
        ? "Back to Archive"
        : "Back to Employees";

  // =========================================================
  // PAGE
  // =========================================================

  return (
    <>
      <Helmet>
        <title>Personal Information | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="employee-profile">
        {/* =================================================
            HISTORICAL RECORD BANNER
            Only archived / trashed profiles render this.
        ================================================= */}

        {isHistorical && (
          <HistoricalRecordBanner
            state={historicalState}
            stateAt={
              historicalInfo?.state_at ||
              employeeData.archived_at ||
              employeeData.trashed_at ||
              employeeData.deleted_at
            }
            stateActor={historicalInfo?.state_actor}
          />
        )}

        {/* =================================================
            PROFILE HEADER
        ================================================= */}

        <ProfileHeader
          backToEmployees={() => navigate(historicalBackTo)}
          backLabel={historicalBackLabel}
          historical={isHistorical}
          trashed={historicalState === "trashed"}
          employee={employee}

          onGenerateCertificate={handleGenerateCertificate}
          
          onPromote={() => {
            setPromotionMode("new-position");
            setShowPromoteForm(true);
          }}
          onSuspension={() => {
            setEditingSuspension(null);
            setShowSuspensionForm(true);
          }}
          canCreateSuspension={myPermissions ? myPermissions.employees?.createSuspension !== false : true}
          canRemoveSuspension={myPermissions ? myPermissions.employees?.removeSuspension !== false : true}
          hasActiveSuspension={Boolean(activeSuspension)}
          suspensionActive={suspensionRestrictionActive}
          onRemoveSuspension={() => setShowRemoveSuspensionForm(true)}
          underSuspension={Boolean(activeSuspension)}
          onStepIncrement={() => {
            if (suspensionRestrictionActive) return;
            setPromotionMode("same-position");
            setShowPromoteForm(true);
          }}
          onDelete={handleDelete}
          onArchive={handleArchive}
          onOpenExport={(target) => {
            if (target === "leave") setLeaveExportYear("all");
            setExportTarget(target);
          }}
          actionsDisabled={Boolean(editingBox)}
          promoteDisabled={serviceRecords !== null && serviceRecords.length === 0}
          onAddServiceRecord={handleAddServiceRecord}
        />

        {/* =================================================
            PROFILE TABS
        ================================================= */}

        <ProfileTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          showComparison={isHistorical}
        />

        {activeTab === "comparison" && isHistorical && (
          <HistoricalRecordComparison data={historicalInfo} loading={!historicalLoaded} />
        )}

        {/* =================================================
            OVERVIEW
        ================================================= */}

        {activeTab === "personal" && (
          <div className="personal-info-content">
          <div className="profile-grid">
            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <InfoCard
              title="Personal Information"
              className={`personal-info-card${
                isBoxEditing("personal") ? " is-editing" : ""
              }`}
              actions={
                !isHistorical && !isBoxEditing("personal") && !isBoxEditing("contact") && (
                  <button
                    type="button"
                    className="box-edit-btn"
                    onClick={() => handleBoxEdit("personal")}
                    disabled={savingBox || !canEditEmployee}
                    title={
                      !canEditEmployee
                        ? "Action unavailable: You do not have permission to edit."
                        : undefined
                    }
                  >
                    <Pencil size={13} strokeWidth={2.2} /> Edit
                  </button>
                )
              }
            >
              {false ? (
                <div style={{ maxHeight: "60vh", overflowY: "auto", paddingRight: "4px" }}>
                <PersonalInfoForm
                  values={personalDraft}
                  onChange={updatePersonalField}
                  errors={personalErrors}
                  fields={EMPLOYEE_PERSONAL_FIELDS}
                />
                 </div>
              ) : (
                <>
              <EditableRow
                readOnly
                label="Full Name"
                hideActions active={false}
                saving={savingBox}
                hideLabelWhenEditing
              >
                {false ? (
                  <div className="editable-name-inputs">
                    <label className="editable-name-field">
                      <span className="editable-name-label">First Name</span>
                      <input
                        name="first_name"
                        autoComplete="off"
                        value={toUpperName(personalDraft.first_name)}
                        onChange={(e) =>
                          setPersonalDraft((p) => ({ ...p, first_name: toUpperName(e.target.value) }))
                        }
                        aria-label="First name"
                      />
                    </label>
                    <label className="editable-name-field">
                      <span className="editable-name-label">Middle Name</span>
                      <input
                        name="middle_name"
                        autoComplete="off"
                        value={toUpperName(personalDraft.middle_name)}
                        onChange={(e) =>
                          setPersonalDraft((p) => ({ ...p, middle_name: toUpperName(e.target.value) }))
                        }
                        aria-label="Middle name"
                      />
                    </label>
                    <label className="editable-name-field">
                      <span className="editable-name-label">Last Name</span>
                      <input
                        name="last_name"
                        autoComplete="off"
                        value={toUpperName(personalDraft.last_name)}
                        onChange={(e) =>
                          setPersonalDraft((p) => ({ ...p, last_name: toUpperName(e.target.value) }))
                        }
                        aria-label="Last name"
                      />
                    </label>
                  </div>
                ) : (
                  employee.fullName
                )}
              </EditableRow>

              {personalData.sex === "Female" && personalData.civil_status_code === "Married" && (
                <EditableRow readOnly label="Maiden Name" hideActions active={false} saving={savingBox}>
                  {[personalData.maiden_first_name, personalData.maiden_middle_name, personalData.maiden_last_name].filter(Boolean).join(" ") ? toUpperName([personalData.maiden_first_name, personalData.maiden_middle_name, personalData.maiden_last_name].filter(Boolean).join(" ")) : <NotSpecified />}
                </EditableRow>
              )}

              <EditableRow readOnly label="Sex" hideActions active={false} saving={savingBox}>
                {false ? (
                  <SexRadio
                    name="sex"
                    value={personalDraft.sex}
                    onSelect={(name, value) =>
                      setPersonalDraft((p) => ({ ...p, sex: value }))
                    }
                  />
                ) : (
                  employee.sex
                )}
              </EditableRow>

              <EditableRow readOnly label="Date of Birth" hideActions active={false} saving={savingBox}>
                {false ? (
                  <DatePicker
                    type="date"
                    name="date_of_birth"
                    value={personalDraft.date_of_birth}
                    onChange={(e) =>
                      setPersonalDraft((p) => ({ ...p, date_of_birth: e.target.value }))
                    }
                  />
                ) : (
                  employee.birthDate
                )}
              </EditableRow>

              <EditableRow readOnly label="Birthplace" hideActions active={false} saving={savingBox}>
                {false ? (
                  <input
                    type="text"
                    value={personalDraft.birthplace}
                    onChange={(e) =>
                      setPersonalDraft((p) => ({ ...p, birthplace: e.target.value }))
                    }
                    maxLength={255}
                    placeholder="Enter birthplace"
                  />
                ) : (
                  employee.birthplace
                )}
              </EditableRow>

              <EditableRow readOnly label="Civil Status" hideActions active={false} saving={savingBox}>
                {false ? (
                  <ComboField
                    label="Civil Status"
                    name="civil_status"
                    value={personalDraft.civil_status_code}
                    onSelect={(name, value) =>
                      setPersonalDraft((p) => ({ ...p, civil_status_code: value }))
                    }
                    options={CIVIL_STATUS_OPTIONS}
                  />
                ) : (
                  employee.civilStatus
                )}
              </EditableRow>

              <EditableRow readOnly label="Citizenship" hideActions active={false} saving={savingBox}>
                {false ? (
                  <ComboField
                    label="Citizenship"
                    name="citizenship"
                    value={personalDraft.citizenship_code}
                    onSelect={(name, value) =>
                      setPersonalDraft((p) => ({ ...p, citizenship_code: value }))
                    }
                    options={CITIZENSHIP_OPTIONS}
                  />
                ) : (
                  employee.citizenship
                )}
              </EditableRow>

              <EditableRow readOnly label="TIN Number" hideActions active={false} saving={savingBox}>
                {false ? (
                  <input
                    type="text"
                    value={personalDraft.tin}
                    onChange={(e) =>
                      setPersonalDraft((p) => ({
                        ...p,
                        tin: formatTinInput(e.target.value),
                      }))
                    }
                    inputMode="numeric"
                    maxLength={TIN_MAX_DIGITS + 4}
                    placeholder="Enter TIN"
                  />
                ) : (
                  employee.tin
                )}
              </EditableRow>

              <EditableRow readOnly label="Eligibility" hideActions active={false} saving={savingBox}>
                {false ? (
                  <AutoGrowTextarea
                    value={personalDraft.eligibility}
                    onChange={(e) =>
                      setPersonalDraft((p) => ({ ...p, eligibility: e.target.value }))
                    }
                    placeholder="Enter eligibility"
                  />
                ) : (
                  employee.eligibility
                )}
              </EditableRow>
                </>
              )}
            </InfoCard>

            {/* =================================================
                PLANTILLA INFORMATION
                READ ONLY
            ================================================= */}

            <InfoCard title="Plantilla Information">
              <InfoRow label="Plantilla Item No." value={employee.plantillaNo} />
              <InfoRow label="Position Title" value={employee.position} />
              <InfoRow label="Salary Grade" value={employee.salaryGrade} />
              <InfoRow label="Step" value={employee.step} />
              <InfoRow label="Area" value={employeeData.area_name} />
              <InfoRow label="Area Type" value={employee.type} />
              <InfoRow label="Position Level" value={employee.level} />
              <InfoRow label="P/P/A Attribution" value={employee.attribution} />
              <InfoRow label="Operating Unit" value={employee.operatingUnit} />
              <InfoRow label="Place of Assignment" value={employee.assignment} />
            </InfoCard>

            {/* =================================================
                APPOINTMENT INFORMATION
                READ ONLY
            ================================================= */}

            <InfoCard title="Appointment Information">
              <InfoRow
                label="Original Appointment"
                value={employee.originalAppointment}
              />

              <InfoRow label="Last Promotion" value={employee.lastPromotion} />

              <InfoRow
                label="Employment Status"
                value={employee.appointmentStatus}
              />

           </InfoCard>

            {/* =================================================
                CONTACT INFORMATION
            ================================================= */}

            <InfoCard
              title="Contact Information"
              className={`personal-info-card${isBoxEditing("contact") ? " is-editing" : ""}`}
              actions={
                !isHistorical && !isBoxEditing("personal") && !isBoxEditing("contact") && (
                  <button
                    type="button"
                    className="box-edit-btn"
                    onClick={() => handleBoxEdit("contact")}
                    disabled={savingBox || !canEditEmployee}
                    title={
                      !canEditEmployee
                        ? "Action unavailable: You do not have permission to edit."
                        : undefined
                    }
                  >
                    <Pencil size={13} strokeWidth={2.2} /> Edit
                  </button>
                )
              }
            >
              {false ? (
                <PersonalInfoForm
                  values={contactDraft}
                  onChange={updateContactField}
                  errors={contactErrors}
                  fields={EMPLOYEE_CONTACT_FIELDS}
                />
              ) : (
                <>
                  <EditableRow readOnly label="Email Address" hideActions active={false} saving={savingBox}>
                    <span className="plain-case">{employee.email}</span>
                  </EditableRow>

                  <EditableRow readOnly label="Mobile Number" hideActions active={false} saving={savingBox}>
                    {employee.contact}
                  </EditableRow>

                  <EditableRow readOnly label="Residential Address" hideActions active={false} saving={savingBox}>
                    {employee.address}
                  </EditableRow>
                </>
              )}
                         </InfoCard>
           </div>

           {(isBoxEditing("personal") || isBoxEditing("contact")) &&
             createPortal(
               <>
                 <style>{`
                   @keyframes empModalOverlayIn { from { opacity: 0; } to { opacity: 1; } }
                   @keyframes empModalIn { from { opacity: 0; transform: translateY(16px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
                 `}</style>
                 <div
                   className="confirm-overlay"
                   style={{ animation: "empModalOverlayIn 0.2s ease" }}
                   onMouseDown={(event) => {
                     if (event.target === event.currentTarget && !savingBox && !hasUnsavedBoxChanges()) handleBoxCancel();
                   }}
                 >
                   <div
                     className="info-card personal-info-card"
                     style={{ maxWidth: "520px", width: "100%", animation: "empModalIn 0.25s ease" }}
                     role="dialog"
                     aria-modal="true"
                   >
                     <div className="info-card-header">
                       <h3 style={{ color: "var(--primary-color)", fontSize: 14, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                         {isBoxEditing("personal")
                           ? "Edit Personal Information"
                           : "Edit Contact Information"}
                       </h3>
                       <div className="info-card-actions">
                         <button type="button" className="box-cancel-btn" onClick={handleBoxCancel} disabled={savingBox}>
                           Cancel
                         </button>
                         <button type="button" className="box-save-btn" onClick={() => handleBoxSave(isBoxEditing("personal") ? "personal" : "contact")} disabled={savingBox}>
                           {savingBox ? "Saving…" : "Save Changes"}
                         </button>
                       </div>
                     </div>
                     <div className="info-card-body" style={{ maxHeight: "60vh", overflowY: "auto", paddingRight: "4px", padding: "14px 18px" }}>
                       <PersonalInfoForm
                         values={isBoxEditing("personal") ? personalDraft : contactDraft}
                         onChange={isBoxEditing("personal") ? updatePersonalField : updateContactField}
                         errors={isBoxEditing("personal") ? personalErrors : contactErrors}
                         fields={isBoxEditing("personal") ? EMPLOYEE_PERSONAL_FIELDS : EMPLOYEE_CONTACT_FIELDS}
                       />
                     </div>
                   </div>
                 </div>
               </>,
               document.body,
             )}

           </div>
         )}  

        {/* =================================================
            SERVICE HISTORY
        ================================================= */}

        {activeTab === "suspension" && (
          <Suspension
            formatDateValue={formatDateValue}
            suspensionHistory={suspensionHistory}
            onDelete={refreshSuspensions}
            onEdit={(item) => {
              setEditingSuspension(item);
              setShowSuspensionForm(true);
            }}
            readOnly={isHistorical}
          />
        )}

        {activeTab === "history" && (
          <ServiceRecord
            employeeId={id}
            employeeName={employee.fullName}
            refreshKey={refreshKey}
            onUpdated={() => setRefreshKey((k) => k + 1)}
            onGoToSuspensions={() => setActiveTab("suspension")}
            readOnly={isHistorical}
            openAdd={openAddServiceRecord}
            onAddOpened={() => setOpenAddServiceRecord(false)}
            suspensionRestricted={suspensionRestrictionActive}
            suspensionStart={activeSuspension?.suspension_start || activeSuspension?.start_date || null}
          />
        )}

        {activeTab === "leave" && (
          <LeaveRecordsTab
            employeeId={id}
            readOnly={isHistorical}
            suspensionRestricted={suspensionRestrictionActive}
            suspensionStart={activeSuspension?.suspension_start || activeSuspension?.start_date || null}
            suspensionEnd={activeSuspension?.suspension_end || activeSuspension?.end_date || null}
          />
        )}

        {activeTab === "certificates" && (
          <CertificateHistory
            employeeId={id}
            employeeName={employee.fullName}
            refreshKey={certificateHistoryRefreshKey}
          />
        )}


      </div>

      {/* =====================================================
          DELETE CONFIRMATION — simple confirm
      ===================================================== */}

      <ConfirmDialog
        open={showDeleteConfirm && !suspensionRestrictionActive}
        title="Move this employee to Trash?"
        subject={employee.fullName}
        message={`${employee.fullName || "This employee record"} will be moved to the Trash Bin. The record and its related data will be excluded from all active lists, but you can restore it — or delete it permanently — from there.`}
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        danger
        busy={deletingEmployee}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      {/* =====================================================
          ARCHIVE CONFIRMATION — reuses ConfirmDialog (primary,
          non-danger style with its auto archive icon). On failure the
          dialog switches to a danger "Try Again" state, mirroring the
          promotion dialog.
      ===================================================== */}

      <ConfirmDialog
        open={showArchiveConfirm && !suspensionRestrictionActive}
        title={archiveError ? "Failed to archive employee" : "Archive this employee?"}
        subject={employee.fullName}
        message={
          archiveError ||
          `${employee.fullName || "This employee record"} will be removed from the active employee lists. All records are fully preserved — service history, promotions, and audit logs — and the employee can be restored from the Archive page.`
        }
        confirmLabel={archiveError ? "Try Again" : "Archive Employee"}
        cancelLabel="Cancel"
        danger={Boolean(archiveError)}
        busy={deletingEmployee}
        onConfirm={confirmArchive}
        onCancel={() => setShowArchiveConfirm(false)}
      />

      <ConfirmDialog
        open={showSuspensionDeleteConfirm}
        title="Remove suspension?"
        message="This will mark the suspension as removed and delete its Service Record entry. The suspension stays in the Suspension History, marked as removed, with the reason recorded in the audit history."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        danger={true}
        onConfirm={confirmRemoveSuspension}
        onCancel={() => {
          setShowSuspensionDeleteConfirm(false);
          setSuspensionRemovalReason("");
        }}
      >
        <label className="confirm-field">
          <span>
            Reason for removal <em>(required)</em>
          </span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="e.g. Duplicate entry, encoded by mistake"
            value={suspensionRemovalReason}
            onChange={(event) => setSuspensionRemovalReason(event.target.value)}
            autoFocus
          />
        </label>
      </ConfirmDialog>

      {/* box discard dialog handled below */}


      <ConfirmDialog
        open={showBoxDiscardDialog}
        title="Discard unsaved changes?"
        message="You have unsaved edits in the current box. Discard them and edit the other box?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger={true}
        onConfirm={confirmDiscardBoxEdit}
        onCancel={cancelDiscardBoxEdit}
      />

      {/* =====================================================
          PROMOTION FORM
      ===================================================== */}

      {showPromoteForm && !suspensionRestrictionActive && (
        <Promote
          employee={employee}
          currentSalary={promotionBaseline?.salary}
          initialPromotionType={promotionMode}
          onClose={() => setShowPromoteForm(false)}
          onSubmit={handlePromotion}
          minPromotionDate={minPromotionDate}
        />
      )}
      {showSuspensionForm && (
        <SuspensionForm
          employee={employee}
          suspension={editingSuspension}
          saving={false}
          onClose={() => {
            setEditingSuspension(null);
            setShowSuspensionForm(false);
          }}
          onSubmit={handleSuspensionFormSubmit}
        />
      )}

      {showRemoveSuspensionForm && (
        <RemoveSuspensionForm
          employee={employee}
          suspensionId={activeSuspension?.suspension_id}
          saving={false}
          onClose={() => setShowRemoveSuspensionForm(false)}
          onSubmit={handleRemoveSuspensionFormSubmit}
        />
      )}


      {certificateValues && !suspensionRestrictionActive && (
        <CertificateModal
          employeeId={id}
          initialValues={certificateValues}
          onClose={() => setCertificateValues(null)}
          onGenerated={() =>
            setCertificateHistoryRefreshKey((key) => key + 1)
          }
        />
      )}

      {exportTarget && exportOptions && (
        <ExportPreviewModal
          title={`Export ${exportOptions.label}`}
          formats={exportOptions.formats}
          buildPdf={buildExportPreviewPdf}
          buildXlsxPreview={buildExportPreviewXlsx}
          previewKey={exportPreviewKey}
          onDownload={exportHandlers[exportTarget]}
          leaveYear={exportTarget === "leave" ? leaveExportYear : "all"}
          onLeaveYearChange={exportTarget === "leave" ? setLeaveExportYear : null}
          leaveYearOptions={exportTarget === "leave" ? leaveExportYearOptions : []}
          details={
            // The Service Record details are part of both documents: the
            // Service Record export, and the All Data export (its Service
            // Record pages are the same form). The Leave Record carries its
            // own header and certification fields.
            exportTarget === "leave"
              ? {
                  fields: LEAVE_RECORD_DETAIL_FIELDS,
                  values: leaveRecordDetails,
                  onChange: setLeaveRecordEdits,
                }
              : (exportTarget === "history" || exportTarget === "all") &&
                  serviceRecordDetails
                ? {
                    fields: SERVICE_RECORD_DETAIL_FIELDS,
                    values: serviceRecordDetails,
                    onChange: setServiceRecordDetails,
                  }
                : null
          }
          onClose={() => setExportTarget(null)}
        />
      )}

      {/* =====================================================
          PROMOTION CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={showPromoteConfirm && !suspensionRestrictionActive}
        title={
          promotionError
            ? pendingPromotionData?.isSamePosition
              ? "Failed to record step increment"
              : "Failed to record promotion"
            : pendingPromotionData?.isSamePosition
              ? "Record this step increment?"
              : "Record this promotion?"
        }
        message={
          promotionError ||
          (pendingPromotionData?.isSamePosition
            ? "This will close the current service record and open a new one effective on the step increment date. The employee's position and Personal Information stay unchanged — only the service record and step change. This action cannot be undone."
            : "This will close the current service record and open a new one effective on the promotion date. This action cannot be undone.")
        }
        confirmLabel={
          promotionError
            ? "Try Again"
            : pendingPromotionData?.isSamePosition
              ? "Confirm Step Increment"
              : "Confirm Promotion"
        }
        cancelLabel="Cancel"
        icon={promotionError ? undefined : TrendingUp}
        danger={Boolean(promotionError)}
        busy={promoting}
        onConfirm={confirmPromotion}
        onCancel={() => setShowPromoteConfirm(false)}
      />

    </>
  );
  }
