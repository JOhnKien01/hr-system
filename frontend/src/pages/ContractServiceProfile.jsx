import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import usePermission from "../hooks/usePermission";
import useContextMenuDismiss from "../hooks/useContextMenuDismiss";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, Award, Check, Ellipsis, History, Pencil, Trash2, User, X } from "lucide-react";

import ContractServiceProfileHeader from "../components/contracts/ContractServiceProfileHeader";
import COSCertificateModal from "../components/certificates/COSCertificateModal";
import ManageContractModal from "../components/contracts/ManageContractModal";
import ProfileTabs from "../components/employees/ProfileTabs";
import CertificateHistory from "../components/certificates/CertificateHistory";
import InfoCard from "../components/ui/InfoCard";
import InfoRow from "../components/ui/InfoRow";
import EditableRow from "../components/ui/EditableRow";
import NotSpecified from "../components/ui/NotSpecified";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import ServiceRecordAuthDialog from "../components/service-records/ServiceRecordAuthDialog";
import useServiceRecordAuth from "../hooks/useServiceRecordAuth";
import HistoricalRecordBanner from "../components/archive/HistoricalRecordBanner";
import ArchiveConfirmDialog from "../components/archive/ArchiveConfirmDialog";
import CheckboxCheckIcon from "../components/ui/CheckboxCheckIcon";

import PersonalInfoForm from "../components/employees/PersonalInfoForm";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";
import { formatDisplayDate } from "../utils/date";
import { formatTinDisplay, normalizeTin } from "../utils/tin";
import { normalizeMobileNumber, formatMobileDisplay } from "../utils/validation";
import { toUpperName, upperNameValue, upperTextFields, formatSuffix } from "../utils/nameFormat";
import { formatEmployeeName } from "../utils/display";
import { showError, showSuccess, showWarning } from "../utils/toast";
import { getExportDefaults } from "../utils/exportDefaults";
import { loadExportDefaults } from "../utils/exportDefaultsLoader";
import {
  contractExportRecord,
  contractXlsxPreview,
  exportContractProfilePDF,
  exportContractProfileXLSX,
} from "../utils/employeeExport";

import {
  getContractEmployeeById,
  getContractServiceRecords,
  deleteContractServiceRecord,
  updateContractServiceRecord,
  updateContractEmployee,
} from "../api/contractApi";
import { deleteEmployee } from "../api/employeeApi";
import { archiveEmployee, getEmployeeHistoricalRecord } from "../api/recordStateApi";

import "../styles/pages/EmployeeProfile.css";
import "../styles/pages/ContractServiceProfile.css";
import "../styles/components/ServiceRecordTable.css";
// Shared popup-menu styles (.employee-context-menu) used by the row action menu.
import "../styles/pages/Employees.css";

// The contract profile's own tabs.
const CONTRACT_PROFILE_TABS = [
  { key: "personal", label: "Personal Information", icon: User },
  { key: "history", label: "Contract Records", icon: History },
  { key: "certificates", label: "Certificate History", icon: Award },
];

// Personal Information fields this record edits, in display order. Keys match
// the PUT /employees/contract/:id payload (tin_id / civil_status / citizenship).
const CONTRACT_PERSONAL_FIELDS = [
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
  "civil_status",
  "citizenship",
  "tin_id",
  "eligibility",
];

const CONTRACT_CONTACT_FIELDS = ["email", "contact_number", "residential_address"];

// Server field names → this form's draft keys, so a validation failure lands
// beside the input that caused it.
const CONTRACT_SERVER_FIELD_MAP = {
  first_name: "first_name",
  middle_name: "middle_name",
  last_name: "last_name",
  suffix_name: "suffix_name",
  sex: "sex",
  date_of_birth: "date_of_birth",
  birthplace: "birthplace",
  civil_status: "civil_status",
  maiden_name: "maiden_name",
  maiden_first_name: "maiden_first_name",
  maiden_middle_name: "maiden_middle_name",
  maiden_last_name: "maiden_last_name",
  citizenship: "citizenship",
  tin_id: "tin_id",
  tin_number: "tin_id",
  eligibility: "eligibility",
  residential_address: "residential_address",
  residentialAddress: "residential_address",
};

function mapContractServerErrors(fields = {}) {
  const mapped = {};

  for (const [key, message] of Object.entries(fields)) {
    const target = CONTRACT_SERVER_FIELD_MAP[key];
    if (target) mapped[target] = String(message);
  }

  return mapped;
}

// Human labels for the per-field save toast.
const FIELD_ERROR_LABELS = {
  first_name: "First name",
  middle_name: "Middle name",
  last_name: "Last name",
  sex: "Sex",
  date_of_birth: "Date of Birth",
  birthplace: "Birthplace",
  civil_status: "Civil status",
  maiden_name: "Maiden name",
  maiden_first_name: "Maiden first name",
  maiden_middle_name: "Maiden middle name",
  maiden_last_name: "Maiden last name",
  citizenship: "Citizenship",
  tin_id: "TIN ID",
  eligibility: "Eligibility",
  residential_address: "Residential Address",
  engagement_date: "Date hired",
  separation_date: "Date of separation",
};

function formatMobileNumber(value) {
  if (value === null || value === undefined || value === "") return "";
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  let subscriber = digits;
  if (subscriber.startsWith("63") && subscriber.length >= 11) subscriber = subscriber.slice(2);
  if (subscriber.startsWith("0") && subscriber.length >= 10) subscriber = subscriber.slice(1);
  if (subscriber.length > 10) subscriber = subscriber.slice(-10);
  if (subscriber.length !== 10 || !subscriber.startsWith("9")) {
    return String(value).trim();
  }
  return `+63 ${subscriber.slice(0, 3)} ${subscriber.slice(3, 6)} ${subscriber.slice(6, 10)}`;
}

// Only these destinations are trusted from navigation state — a direct link
// or a stale/foreign state must never redirect somewhere unexpected.
const isCosReturnRoute = (route) =>
  typeof route === "string" &&
  (route === "/archive" ||
    route === "/trash-bin" ||
    route === "/contract-of-service" ||
    route.startsWith("/contract-of-service?"));

export default function ContractServiceProfile() {
  const navigate = useNavigate();
  const { employeeId } = useParams();
  const location = useLocation();

  // Back returns to the section the profile was opened from. State wins;
  // ?from= (already used by the sidebar) is the next best hint; the COS list
  // is the safe fallback for a direct link or a refresh (state is lost then).
  const fromQuery = new URLSearchParams(location.search).get("from");
  const fallbackReturnTo =
    fromQuery === "archive"
      ? "/archive"
      : fromQuery === "trash-bin"
        ? "/trash-bin"
        : "/contract-of-service";
  const stateReturnTo = location.state?.returnTo;
  const returnTo = isCosReturnRoute(stateReturnTo) ? stateReturnTo : fallbackReturnTo;
  const listState = location.state?.listState || null;
  const backLabel =
    returnTo === "/archive"
      ? "Back to Archive"
      : returnTo === "/trash-bin"
        ? "Back to Trash Bin"
        : "Back to Contract of Service";
  // List pages restore from location.state.listState, so nest it under that
  // key — passing the bare object loses activeTab and drops the user on the
  // default Plantilla tab.
  const goBack = () =>
    navigate(returnTo, listState ? { state: { listState } } : undefined);

  /*
  =========================================================
  LOAD — fetch the record from the database so a refresh or
  deep link always shows real data (no reliance on route
  state like the old page).
  =========================================================
  */

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [employee, setEmployee] = useState(null);
  const [historicalInfo, setHistoricalInfo] = useState(null);

  // EVERY contract period this personnel has held — the Contract History
  // tab renders all of them, never just the latest.
  const [historyRecords, setHistoryRecords] = useState(null);
  const [historyError, setHistoryError] = useState(null);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState([]);
  const [historyDeleteOpen, setHistoryDeleteOpen] = useState(false);
  const [deletingHistory, setDeletingHistory] = useState(false);
  // Row action menu ({ record, x, y }) and the record awaiting delete confirmation.
  const [historyMenu, setHistoryMenu] = useState(null);
  const [historyRowDeleteTarget, setHistoryRowDeleteTarget] = useState(null);
  // Inline row editing — the same in-place pattern as the Service Record
  // table: the id of the contract period being edited plus its draft values.
  const [editingHistoryId, setEditingHistoryId] = useState(null);
  const [historyEditValues, setHistoryEditValues] = useState(null);
  const [savingHistory, setSavingHistory] = useState(false);
  const historyMenuRef = useRef(null);

  useContextMenuDismiss(Boolean(historyMenu), historyMenuRef, () =>
    setHistoryMenu(null),
  );
  // Contract-record writes require the Application Lock credentials first.
  // The passcode is held only while a delete confirmation is pending.
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();
  const historyPasscodeRef = useRef("");

  // "personal" | "history" | "certificates" — only the selected tab's
  // section is rendered; the fetched record itself is never touched.
  const [activeTab, setActiveTab] = useState("personal");

  const loadContractEmployee = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelectedHistoryIds([]);
    setHistoryDeleteOpen(false);
    setHistoryMenu(null);

    try {
      const data = await getContractEmployeeById(employeeId);
      setEmployee(data);

      // Archived/trashed contracts show the historical banner and expose
      // only read-only actions.
      if (data.archived_at || data.trashed_at || data.deleted_at) {
        try {
          setHistoricalInfo(await getEmployeeHistoricalRecord(employeeId));
        } catch {
          setHistoricalInfo(null);
        }
      } else {
        setHistoricalInfo(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContractEmployee();
  }, [loadContractEmployee]);

  // Contract History loads on demand (the tab) and refetches whenever the
  // record reloads — i.e. right after a renewal saves.
  useEffect(() => {
    if (activeTab !== "history") return undefined;

    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistoryRecords(null);
    setHistoryError(null);

    getContractServiceRecords(employeeId)
      .then((rows) => {
        if (!cancelled) setHistoryRecords(Array.isArray(rows) ? rows : []);
      })
      .catch((err) => {
        if (!cancelled) setHistoryError(err.message || "Could not load contract records.");
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, employeeId, employee]);

  const handleManageContractComplete = useCallback(
    async (decision) => {
      // "Do Not Renew" archives the record immediately, so it is gone from the
      // active list — open the Archive, the same destination the Archive
      // action's flow belongs to.
      if (decision === "do_not_renew") {
        navigate("/archive");
        return;
      }

      // Renewal: re-read the record (new dates / type) so the profile reflects
      // exactly what was stored.
      await loadContractEmployee();
    },
    [loadContractEmployee, navigate],
  );

  const toggleHistorySelection = (recordId) => {
    setSelectedHistoryIds((previous) =>
      previous.includes(recordId)
        ? previous.filter((id) => id !== recordId)
        : [...previous, recordId],
    );
  };

  const toggleAllHistoryRecords = () => {
    if (!historyRecords?.length) return;
    const allSelected = historyRecords.every((record) =>
      selectedHistoryIds.includes(record.record_id),
    );
    setSelectedHistoryIds(
      allSelected ? [] : historyRecords.map((record) => record.record_id),
    );
  };

  // Row three-dot menu — mirrors ServiceRecordTable's popup: one menu open at
  // a time, anchored under the clicked button, closed on outside click/scroll.
  const openHistoryMenu = (event, record) => {
    event.stopPropagation();
    const trigger = event.currentTarget;
    const rect = trigger.getBoundingClientRect();
    setHistoryMenu((previous) =>
      previous
        ? null
        : {
            record,
            trigger,
            x: rect.right,
            y: rect.bottom + 4,
            anchorTop: rect.top,
            anchorBottom: rect.bottom,
            alignRight: true,
          },
    );
  };

  // Right-clicking a row opens the same Edit/Delete menu, anchored at the
  // pointer - mirrors ServiceRecordTable's handler. Archived/trashed profiles
  // are read-only, so only the browser's own menu shows there.
  const openHistoryContextMenu = (event, record) => {
    event.preventDefault();
    if (isHistorical) return;
    setHistoryMenu({
      record,
      x: event.clientX,
      y: event.clientY + 4,
      anchorTop: event.clientY,
      anchorBottom: event.clientY,
      alignRight: false,
    });
  };

  // Inline edit — a contract period is corrected in place through its
  // Reason / Remarks only: the dates stay read-only display values, and the
  // action column becomes Save / Cancel for the remark. Date changes happen
  // in the Renew Contract workflow, never through this action.
  const updateHistoryField = (field, value) => {
    setHistoryEditValues((previous) => ({ ...previous, [field]: value }));
  };

  const startHistoryEdit = (record) => {
    if (isHistorical) return;
    setEditingHistoryId(record.record_id);
    setHistoryEditValues({
      separation_cause: record.separation_cause || "",
    });
  };

  const cancelHistoryEdit = () => {
    setEditingHistoryId(null);
    setHistoryEditValues(null);
  };

  const saveHistoryEdit = async () => {
    if (!editingHistoryId || !historyEditValues || savingHistory) return;

    // Remarks-only editing: the dates are preserved untouched — only the
    // remark is sent, and the backend leaves the other columns alone.
    const remarks = (historyEditValues.separation_cause || "").trim();
    if (remarks.length > 255) {
      showError("Reason / Remarks is too long. Maximum 255 characters.", {
        key: "contract-history",
      });
      return;
    }

    const passcode = await requireAuth("save your changes to this contract record");
    if (!passcode) return;

    setSavingHistory(true);
    try {
      await updateContractServiceRecord(
        employeeId,
        editingHistoryId,
        { separation_cause: remarks || null },
        passcode,
      );
      cancelHistoryEdit();

      // Re-read the list so the remark (Original / Renewed / Current) reflects
      // the stored period instead of the values this page just typed.
      try {
        const refreshed = await getContractServiceRecords(employeeId);
        setHistoryRecords(Array.isArray(refreshed) ? refreshed : []);
        setHistoryError(null);
        showSuccess("Contract record updated successfully.", {
          key: "contract-history",
        });
      } catch (refreshErr) {
        setHistoryError(
          refreshErr.message ||
            "Contract record updated, but history could not be refreshed.",
        );
        showWarning(
          "Contract record updated, but the history could not be refreshed.",
          { key: "contract-history" },
        );
      }
    } catch (err) {
      showError(
        err.message || "Could not update the contract record. Please try again.",
        { key: "contract-history" },
      );
    } finally {
      setSavingHistory(false);
    }
  };

  useEffect(() => {
    if (!historyMenu) return undefined;
    const close = () => setHistoryMenu(null);
    const closeOnClick = (event) => {
      if (historyMenuRef.current?.contains(event.target)) return;
      close();
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") close();
    };
    const syncPosition = () => {
      if (!historyMenu.trigger) {
        close();
        return;
      }
      if (!document.contains(historyMenu.trigger)) {
        close();
        return;
      }
      const rect = historyMenu.trigger.getBoundingClientRect();
      const outOfView =
        rect.bottom < 0 ||
        rect.top > window.innerHeight ||
        rect.right < 0 ||
        rect.left > window.innerWidth;
      if (outOfView) {
        close();
        return;
      }
      setHistoryMenu((previous) =>
        previous?.trigger === historyMenu.trigger
          ? {
              ...previous,
              x: rect.right,
              y: rect.bottom + 4,
              anchorTop: rect.top,
              anchorBottom: rect.bottom,
              alignRight: true,
            }
          : previous,
      );
    };
    document.addEventListener("click", closeOnClick);
    document.addEventListener("scroll", syncPosition, true);
    window.addEventListener("resize", syncPosition);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("click", closeOnClick);
      document.removeEventListener("scroll", syncPosition, true);
      window.removeEventListener("resize", syncPosition);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [historyMenu]);

  // Keep the popup inside the viewport and anchored to its trigger.
  useEffect(() => {
    if (!historyMenu || !historyMenuRef.current) return;
    const { innerWidth, innerHeight } = window;
    const menuRect = historyMenuRef.current.getBoundingClientRect();
    let nextX = historyMenu.x;
    let nextY = historyMenu.y;

    if (historyMenu.alignRight) {
      nextX = historyMenu.x - menuRect.width;
    }

    if (nextX + menuRect.width > innerWidth - 8) {
      nextX = innerWidth - menuRect.width - 8;
    }
    if (nextX < 8) nextX = 8;

    const spaceBelow = innerHeight - historyMenu.anchorBottom - 8;
    const spaceAbove = historyMenu.anchorTop - 8;
    if (nextY + menuRect.height > innerHeight - 8 && spaceAbove > spaceBelow) {
      nextY = historyMenu.anchorTop - menuRect.height - 4;
    }
    if (nextY + menuRect.height > innerHeight - 8) {
      nextY = Math.max(8, innerHeight - menuRect.height - 8);
    }
    if (nextY < 8) nextY = 8;

    if (nextX !== historyMenu.x || nextY !== historyMenu.y) {
      setHistoryMenu((previous) =>
        previous ? { ...previous, x: nextX, y: nextY, alignRight: false } : previous,
      );
    }
  }, [historyMenu]);

  // Single-row delete: the same deletion routine as the bulk flow, confirmed
  // through the HRIS ConfirmDialog.
  const confirmDeleteHistoryRow = async () => {
    if (!historyRowDeleteTarget || deletingHistory) return;
    const recordId = historyRowDeleteTarget.record_id;
    await deleteHistoryRecords([recordId], historyPasscodeRef.current);
    setHistoryRowDeleteTarget(null);
  };

  const confirmDeleteHistory = async () => {
    if (selectedHistoryIds.length === 0 || deletingHistory) return;
    await deleteHistoryRecords([...selectedHistoryIds], historyPasscodeRef.current);
    setHistoryDeleteOpen(false);
  };

  const deleteHistoryRecords = async (idsToDelete, passcode) => {
    setDeletingHistory(true);
    let lastError = null;
    let refreshError = null;
    const deletedIds = [];

    try {
      for (const recordId of idsToDelete) {
        try {
          await deleteContractServiceRecord(employeeId, recordId, passcode);
          deletedIds.push(recordId);
        } catch (err) {
          lastError = err;
          // A rejected passcode will reject every remaining request too;
          // stop instead of burning attempts against the shared lockout.
          if (err?.status === 401 || err?.status === 423) break;
        }
      }

      if (deletedIds.length > 0) {
        try {
          const refreshedRecords = await getContractServiceRecords(employeeId);
          setHistoryRecords(Array.isArray(refreshedRecords) ? refreshedRecords : []);
          setHistoryError(null);
        } catch (err) {
          refreshError = err;
          setHistoryRecords(null);
          setHistoryError(
            err.message || "Contract periods were deleted, but history could not be refreshed.",
          );
        }
        setSelectedHistoryIds((previous) =>
          previous.filter((recordId) => !deletedIds.includes(recordId)),
        );
      }

      if ((lastError || refreshError) && deletedIds.length > 0) {
        const partialDeleteMessage = lastError
          ? `${deletedIds.length} of ${idsToDelete.length} contract records deleted; ${idsToDelete.length - deletedIds.length} could not be deleted.`
          : "Contract records were deleted.";
        showWarning(
          `${partialDeleteMessage}${refreshError ? " Contract Records could not be refreshed." : ""}`,
          { key: "contract-history" },
        );
      } else if (lastError) {
        showError("Could not delete the selected contract records. Please try again.", {
          key: "contract-history",
        });
      } else if (deletedIds.length > 0) {
        showSuccess(
          `${deletedIds.length} ${deletedIds.length === 1 ? "contract record" : "contract records"} deleted successfully.`,
          { key: "contract-history" },
        );
      }
    } finally {
      historyPasscodeRef.current = "";
      setDeletingHistory(false);
    }
  };
  // Which field is being edited right now — or null when no
  // editor is open.
  const [activeField, setActiveField] = useState(null);

  // Draft value while a field is open, so Cancel can simply
  // discard it without touching the loaded record.
  const [fieldDraft, setFieldDraft] = useState("");

  // Separate drafts for the Full Name row's three inputs.
  const [nameDraft, setNameDraft] = useState({
    first_name: "",
    middle_name: "",
    last_name: "",
  });

  const [savingField, setSavingField] = useState(false);

  // Outside-click guard: while a field editor is open, clicking
  // anywhere outside it asks whether to keep editing or discard.
  const [showEditAwayDialog, setShowEditAwayDialog] = useState(false);

  // Full Name is one display row backed by three inputs —
  // edited and saved together.
  const isNameEditing = activeField === "full_name";

  const isFieldActive = (field) => activeField === field;

  const handleFieldActivate = (field, currentValue) => {
    setActiveField(field);
    setFieldDraft(currentValue ?? "");

    if (field === "full_name") {
      setNameDraft({
        first_name: employee.first_name || "",
        middle_name: employee.middle_name || "",
        last_name: employee.last_name || "",
      });
    }
  };

  const handleNameDraftChange = (name, value) => {
    setNameDraft((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const cancelFieldEdit = () => {
    setActiveField(null);
    setFieldDraft("");
    setShowEditAwayDialog(false);
  };

  // While an editor is open, capture clicks anywhere on the page.
  // Clicks inside the open editor row are ignored; anything else
  // opens the "keep editing / discard" dialog instead of closing.
  useEffect(() => {
    if (!activeField) return undefined;

    const handlePointerDown = (event) => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      // Ignore clicks inside the open editor row, or inside any
      // portal overlay (dialogs, date picker popup).
      if (
        target.closest(".editable-row.editing") ||
        target.closest(".date-picker-popup") ||
        target.closest(".confirm-overlay")
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setShowEditAwayDialog(true);
    };

    document.addEventListener("mousedown", handlePointerDown, true);

    return () =>
      document.removeEventListener("mousedown", handlePointerDown, true);
  }, [activeField]);

  // Columns the contract PUT accepts — always send the full record
  // with just the edited field (or the three name parts) overridden.
  const buildContractPayload = (overrides) => ({
    first_name: employee.first_name || "",
    middle_name: employee.middle_name || "",
    last_name: employee.last_name || "",
    suffix_name: employee.suffix_name || "",
    sex: employee.sex || "",
    date_of_birth: (employee.date_of_birth || "").slice(0, 10),
    birthplace: employee.birthplace || "",
    civil_status: employee.civil_status || "",
    maiden_first_name: employee.maiden_first_name || "",
    maiden_middle_name: employee.maiden_middle_name || "",
    maiden_last_name: employee.maiden_last_name || "",
    citizenship: employee.citizenship || "",
    tin_id: employee.tin_id || "",
    email: employee.email || "",
    contact_number: employee.contact_number || "",
    engagement_date: (employee.engagement_date || "").slice(0, 10),
    separation_date: (employee.separation_date || "").slice(0, 10),
    employment_status_name: employee.employment_status_name || "",
    separation_cause: employee.separation_cause || "",
    // The contract PUT is partial: omit a blank Position Title instead of
    // sending "", so editing another box never rewrites (or trips the
    // required rule on) a legacy record that has no position stored.
    ...(employee.position && String(employee.position).trim()
      ? { position: employee.position }
      : {}),
    eligibility: employee.eligibility || "",
    ...overrides,
  });

  // =========================================================
  // PER-BOX BATCH EDITING
  // =========================================================
  const [editingBox, setEditingBox] = useState(null); // 'personal' | 'contract' | 'contact' | null
  const [savingBox, setSavingBox] = useState(false);
  const canEditContract = usePermission("contracts", "edit");
  const canEditContractServiceRecord = usePermission("contracts", "contractServiceRecordsEdit");
  const canDeleteContractServiceRecord = usePermission("contracts", "contractServiceRecordsDelete");
  const [personalDraft, setPersonalDraft] = useState(null);
  const [maidenFirstNameTouched, setMaidenFirstNameTouched] = useState(false);
  // Per-field messages shown beneath the Personal Information controls.
  const [personalErrors, setPersonalErrors] = useState({});
  const [contactDraft, setContactDraft] = useState(null);
  const [contactErrors, setContactErrors] = useState({});
  const [pendingBoxEdit, setPendingBoxEdit] = useState(null);
  const [showBoxDiscardDialog, setShowBoxDiscardDialog] = useState(false);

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
  }, [employeeId]);

  const isBoxEditing = (box) => editingBox === box;

  const hasUnsavedBoxChanges = () => {
    if (editingBox === "personal" && personalDraft && employee) {
      const orig = {
        first_name: employee.first_name || "",
        middle_name: employee.middle_name || "",
        last_name: employee.last_name || "",
        suffix_name: employee.suffix_name || "",
        sex: employee.sex || "",
        date_of_birth: (employee.date_of_birth || "").slice(0, 10),
        birthplace: employee.birthplace || "",
        civil_status: employee.civil_status || "",
        maiden_first_name: employee.maiden_first_name || "",
        maiden_middle_name: employee.maiden_middle_name || "",
        maiden_last_name: employee.maiden_last_name || "",
        citizenship: employee.citizenship || "",
        tin_id: employee.tin_id || "",
        eligibility: employee.eligibility || "",
      };
      return JSON.stringify(personalDraft) !== JSON.stringify(orig);
    }
    if (editingBox === "contact" && contactDraft && employee) {
      const orig = {
        email: employee.email || "",
        contact_number: employee.contact_number || "",
        residential_address: employee.residential_address || "",
      };
      return JSON.stringify(contactDraft) !== JSON.stringify(orig);
    }
    return false;
  };

  const startBoxEdit = (box) => {
    if (!employee) return;
    if (box === "personal") {
      setPersonalDraft({
        first_name: employee.first_name || "",
        middle_name: employee.middle_name || "",
        last_name: employee.last_name || "",
        suffix_name: employee.suffix_name || "",
        sex: employee.sex || "",
        date_of_birth: (employee.date_of_birth || "").slice(0, 10),
        birthplace: employee.birthplace || "",
        civil_status: employee.civil_status || "",
        maiden_first_name: employee.maiden_first_name || (employee.sex === "Female" && employee.civil_status === "Married" ? employee.first_name || "" : ""),
        maiden_middle_name: employee.maiden_middle_name || "",
        maiden_last_name: employee.maiden_last_name || "",
        citizenship: employee.citizenship || "",
        tin_id: employee.tin_id || "",
        eligibility: employee.eligibility || "",
      });
      setMaidenFirstNameTouched(
        !!employee.maiden_first_name &&
          employee.maiden_first_name !== employee.first_name,
      );
    } else if (box === "contact") {
      setContactDraft({
        email: employee.email || "",
        contact_number: employee.contact_number || "",
        residential_address: employee.residential_address || "",
      });
    }
    setEditingBox(box);
  };

  const handleBoxEdit = (box) => {
    const isHistorical = !!(employee && (employee.archived_at || employee.trashed_at || employee.deleted_at));
    if (isHistorical) return;
    if (editingBox && editingBox !== box && hasUnsavedBoxChanges()) {
      setPendingBoxEdit(box);
      setShowBoxDiscardDialog(true);
      return;
    }
    if (editingBox && editingBox !== box) {
      setEditingBox(null);
      setPersonalDraft(null);
      setPersonalErrors({});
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
      if (next.sex === "Female" && next.civil_status === "Married") {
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
    if (savingBox || !employee) return;

    if (box === "personal" && personalDraft) {
      // The same required-name rule the backend enforces, surfaced inline.
      const fieldErrors = {};
      if (!personalDraft.first_name?.trim()) {
        fieldErrors.first_name = "First name is required.";
      }
      if (!personalDraft.last_name?.trim()) {
        fieldErrors.last_name = "Last name is required.";
      }
      if (Object.keys(fieldErrors).length) {
        setPersonalErrors(fieldErrors);
        showError("First name and last name are required.", { key: "contract-save" });
        return;
      }
    }

    setPersonalErrors({});
    setSavingBox(true);
    let saved = false;
    try {
      let overrides = {};
      if (box === "personal" && personalDraft) {
        overrides = {
          first_name: personalDraft.first_name,
          middle_name: personalDraft.middle_name,
          last_name: personalDraft.last_name,
          suffix_name: personalDraft.suffix_name,
          sex: personalDraft.sex,
          date_of_birth: personalDraft.date_of_birth || "",
          birthplace: personalDraft.birthplace || "",
          civil_status: personalDraft.civil_status,
          maiden_first_name: personalDraft.maiden_first_name,
          maiden_middle_name: personalDraft.maiden_middle_name,
          maiden_last_name: personalDraft.maiden_last_name,
          citizenship: personalDraft.citizenship,
          tin_id: normalizeTin(personalDraft.tin_id),
          eligibility: personalDraft.eligibility,
        };
      } else if (box === "contact" && contactDraft) {
        overrides = {
          email: contactDraft.email,
          contact_number: normalizeMobileNumber(contactDraft.contact_number),
          residential_address: contactDraft.residential_address,
        };
      }

      await updateContractEmployee(employeeId, buildContractPayload(upperTextFields(overrides)));
      saved = true;

      const refreshed = await getContractEmployeeById(employeeId);
      setEmployee(refreshed);

      setEditingBox(null);
      setPersonalDraft(null);
      setPersonalErrors({});
      setContactDraft(null);
      showSuccess("Contract of Service information updated successfully.", { key: "contract-save" });
    } catch (err) {
      if (saved) {
        showWarning("Contract of Service information was saved, but the profile could not be refreshed.", { key: "contract-save" });
      } else if (err.fields) {
        const fieldErrors =
          box === "personal" ? mapContractServerErrors(err.fields) : {};
        if (box === "personal") setPersonalErrors(fieldErrors);
        const firstField = Object.keys(fieldErrors)[0];
        const firstMessage = firstField
          ? `${FIELD_ERROR_LABELS[firstField] || firstField}: ${fieldErrors[firstField]}`
          : "";
        showError(`Could not update Contract of Service information: ${firstMessage || "Please try again."}`, { key: "contract-save" });
      } else {
        showError("Could not update Contract of Service information. Please try again.", { key: "contract-save" });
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
    setPersonalErrors({});
    setContactDraft(null);
    if (next) startBoxEdit(next);
  };

  const cancelDiscardBoxEdit = () => {
    setShowBoxDiscardDialog(false);
    setPendingBoxEdit(null);
  };

  // While an editor is open, capture clicks anywhere on the page.
  // Clicks inside the open editor row are ignored; anything else
  // opens the "keep editing / discard" dialog instead of closing.
  useEffect(() => {
    if (!activeField) return undefined;

    const handlePointerDown = (event) => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      // Ignore clicks inside the open editor row, or inside any
      // portal overlay (dialogs, date picker popup).
      if (
        target.closest(".editable-row.editing") ||
        target.closest(".date-picker-popup") ||
        target.closest(".confirm-overlay")
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setShowEditAwayDialog(true);
    };

    document.addEventListener("mousedown", handlePointerDown, true);

    return () =>
      document.removeEventListener("mousedown", handlePointerDown, true);
  }, [activeField]);

  // The contract PUT is a partial update: send ONLY the field this row edited
  // (or the three name parts). Re-sending the whole record made an unrelated
  // edit rewrite — and re-validate — stored values the user never touched, so
  // one legacy value (e.g. an older, longer TIN) blocked every save.
  const handleFieldSave = async () => {
    if (!activeField || savingField) {
      return;
    }

    const field = activeField;

    setSavingField(true);

    let saved = false;
    try {
      const editedValues =
        field === "full_name"
          ? {
              first_name: nameDraft.first_name,
              middle_name: nameDraft.middle_name,
              last_name: nameDraft.last_name,
            }
          : // The TIN is edited in the display format (129-687-942-000) but
            // stored in the canonical form (digits only).
            { [field]: field === "tin_id" ? normalizeTin(fieldDraft) : fieldDraft };

      await updateContractEmployee(employeeId, upperTextFields(editedValues));
      saved = true;

      // Re-fetch so the UI shows the stored (cleaned) values.
      const refreshed = await getContractEmployeeById(employeeId);
      setEmployee(refreshed);

      cancelFieldEdit();

      showSuccess("Contract of Service information updated successfully.", { key: "contract-save" });
    } catch (err) {
      if (saved) {
        showWarning("Contract of Service information was saved, but the profile could not be refreshed.", {
          key: "contract-save",
        });
      } else if (err.fields) {
        // Server-side validation failures carry a fields map —
        // summarize the first message; anything else reports the plain error.
        const firstField = Object.keys(err.fields)[0];
        const firstMessage = firstField
          ? `${FIELD_ERROR_LABELS[firstField] || firstField}: ${err.fields[firstField]}`
          : "";
        showError(`Could not update Contract of Service information: ${firstMessage || "Please try again."}`, {
          key: "contract-save",
        });
      } else {
        showError("Could not update Contract of Service information. Please try again.", {
          key: "contract-save",
        });
      }
    } finally {
      setSavingField(false);
    }
  };

  // DatePicker fires onChange({ target: { name, value } }).
  const handleDateDraftChange = (e) => {
    setFieldDraft(e.target.value);
  };

  // Enter saves, Escape cancels (for text/date inputs).
  const handleFieldEditorKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      // The date picker's own inputs already handle Enter (applying the typed
      // date). Saving here as well would submit the previous draft value
      // before that date reached the draft, and the edit would look lost.
      if (
        event.target instanceof Element &&
        event.target.closest(".date-picker-popup")
      ) {
        return;
      }

      event.preventDefault();
      handleFieldSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelFieldEdit();
    }
  };

  // Full Name row: Enter saves all three name inputs at once.
  const handleNameEditorKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleFieldSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelFieldEdit();
    }
  };

  // Eligibility textarea: Ctrl+Enter saves so newlines still work;
  // Escape still cancels.
  const handleEligibilityEditorKeyDown = (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      handleFieldSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelFieldEdit();
    }
  };

  /*
  =========================================================
  DELETE — mirrors the employee profile flow: confirm first
  (type-to-confirm "trash"), soft-delete via the shared
  personnel endpoint, then toast + navigate back.
  =========================================================
  */

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState(false);

  // Archive confirmation (own dialog state + error slot).
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [archiveError, setArchiveError] = useState(null);

  /*
  =========================================================
  SHARED SUCCESS MODAL
  =========================================================
  */

  /* =========================================================
     CERTIFICATE OF SERVICE — opens the COS modal with the
     contract record's values pre-filled; every field stays
     editable there and the record itself never changes.
  ========================================================== */

  const [certificateValues, setCertificateValues] = useState(null);

  // Manage Contract modal (renew / do not renew) — active records only.
  const [showManageContract, setShowManageContract] = useState(false);

  const handleGenerateCertificate = async () => {
    if (!employee) {
      showError("Contract data is not available.", { key: "certificate" });
      return;
    }

    await loadExportDefaults();
    setCertificateValues({
      // Civil title defaults from the stored sex value (the backend only
      // accepts "Male"/"Female"); still editable in the modal.
      namePrefix: employee.sex === "Male" ? "Mr." : "Ms.",

      fullName: toUpperName(formatEmployeeName(employee)),

      // Position comes from the record's own Position field — still editable
      // in the modal.
      position: employee.position || "",

      // "Contract of Service" or "Job Order" — the record's own status.
      contractType: employee.employment_status_name || "Contract of Service",

      engagementDate: (employee.engagement_date || "").slice(0, 10),
      separationDate: (employee.separation_date || "").slice(0, 10),

      issuedDate: new Date().toLocaleDateString("en-CA"),

      // Signatory defaults come from Settings → Auto Fill; editable in the
      // modal and never hardcoded inside the PDF renderer.
      signatoryName: getExportDefaults().certificateSignatoryName,
      signatoryPosition: getExportDefaults().certificateSignatoryPosition,
    });
  };

  const fullName = employee ? toUpperName(formatEmployeeName(employee)) : "";

  /*
  =========================================================
  EXPORT — the same export the employee profile has: the Export
  button opens the preview modal (PDF / CSV / XLSX), and every
  document is built from this contract record's own data
  (no hard-coded values).
  =========================================================
  */

  // The export modal is open state.
  const [showExportPreview, setShowExportPreview] = useState(false);

  // The contract record mapped onto the field names the export
  // helpers read. Memoized so the preview builders keep a stable
  // identity — the modal rebuilds the preview whenever they change.
  const exportRecord = useMemo(
    () => contractExportRecord(employee),
    [employee],
  );

  // The previews are the very documents the downloads write.
  const buildExportPreviewPdf = useCallback(
    () => exportContractProfilePDF(exportRecord, { save: false }),
    [exportRecord],
  );



  const buildExportPreviewXlsx = useCallback(
    () => contractXlsxPreview(exportRecord),
    [exportRecord],
  );

  const handleExportContractPDF = async () => {
    const blob = await exportContractProfilePDF(exportRecord);
    if (!blob) return null;

    return blob;
  };

  const handleExportContractXLSX = async () => {
    const result = await exportContractProfileXLSX(exportRecord);
    if (!result) return null;

    return result;
  };

  /*
  =========================================================
  ARCHIVE — same flow as the employee profile: the record leaves
  the active contract list but is fully preserved and can be
  restored from the Archive page.
  =========================================================
  */

  const handleArchive = () => {
    setArchiveError(null);
    setShowArchiveConfirm(true);
  };

  const confirmArchive = async () => {
    // Ignore extra clicks while the request is in flight.
    if (deletingRecord) return;
    setDeletingRecord(true);

    try {
      // Contracts are personnel rows, so the shared endpoint applies.
      await archiveEmployee(employeeId);

      setShowArchiveConfirm(false);

      showSuccess("Contract record moved to the Archive.", {
        key: "contract-archive",
      });
      navigate("/contract-of-service");
    } catch (err) {
      // Show the failure inside the confirm dialog so it can be retried.
      setArchiveError(`Failed to archive contract record: ${err.message}`);
      setDeletingRecord(false);
    }
  };

  /*
  =========================================================
  DELETE
  =========================================================
  */

  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  const confirmDelete = async () => {
    setDeletingRecord(true);

    try {
      // Contracts are personnel rows, so the shared endpoint applies —
      // soft delete sends the record to the Trash Bin (restorable there).
      await deleteEmployee(employeeId);

      setShowDeleteConfirm(false);

      showSuccess("Contract record moved to the Trash Bin.", { key: "contract-delete" });
      navigate("/contract-of-service");
    } catch {
      showError("Could not move the Contract of Service record to the Trash Bin. Please try again.", {
        key: "contract-delete",
      });

      setDeletingRecord(false);

      setShowDeleteConfirm(false);
    }
  };

  /*
  =========================================================
  DISPLAY VALUES — view mode. Empty values render the same
  "Not specified" marker the employee profile uses.
  =========================================================
  */

  const displayValue = (field) => {
    const value = (employee || {})[field];
    if (field === "contact_number") {
      const formatted = formatMobileNumber(value);
      return formatted || <NotSpecified />;
    }

    if (!value) return <NotSpecified />;

    if (field === "contact_number") {
      return formatMobileDisplay(value) || value;
    }

    return upperNameValue(field, value);
  };

  const displayDate = (field) => {
    const value = (employee || {})[field];
    if (!value) return <NotSpecified />;

    return formatDisplayDate(value) || value;
  };

  // COS contract dates: prefer the API alias used by the profile payload,
  // falling back to the raw column names so a differently-shaped response
  // still renders the stored dates instead of a missing-value placeholder.
  const contractEngagementDate = (employee || {}).engagement_date
    || (employee || {}).date_hired
    || null;
  const contractSeparationDate = (employee || {}).separation_date
    || (employee || {}).date_of_separation
    || null;

  const displayContractDate = (value) => {
    if (!value) return <NotSpecified />;

    return formatDisplayDate(value) || value;
  };

  // The TIN is shown in the app's standard format (digits in groups of
  // three) - the same utility the input fields use.
  const displayTin = () => {
    const value = (employee || {}).tin_id;
    if (!value) return <NotSpecified />;

    return formatTinDisplay(value);
  };

  // ── LOADING / ERROR / NOT FOUND ──
  // Same treatment as the Plantilla employee profile: the real header and tab
  // bar render immediately with blank values (actions disabled) so the page
  // never jumps once the record arrives, and the shared PageLoader card holds
  // the space the tab content will occupy. Only the page's own header, tabs and
  // message differ — the layout comes from the employee profile styles.
  if (loading) {
    return (
      <div className="employee-profile">
        <ContractServiceProfileHeader
          fullName=""
          firstName=""
          middleName=""
          lastName=""
          statusText=""
          hiredText=""
          actionsDisabled
          historical={false}
          onGenerateCertificate={() => {}}
          onOpenExport={() => {}}
          onManageContract={() => {}}
          onArchive={() => {}}
          onDelete={() => {}}
          onBack={goBack}
          backLabel={backLabel}
        />

        <ProfileTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          tabs={CONTRACT_PROFILE_TABS}
        />

        <div
          className="personal-info-content profile-loading-content"
          style={{ minHeight: 320, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <PageLoader message="Loading contract record..." />
        </div>
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="employee-profile">
        <button
          type="button"
          className="profile-back-button"
          onClick={goBack}
        >
          <ArrowLeft size={22} />
          {backLabel}
        </button>

        <LoadStateMessage
          variant="error"
          title="Couldn't load contract record"
          detail={error}
        />
      </div>
    );
  }

  const historicalState = employee.archived_at
    ? "archived"
    : employee.trashed_at || employee.deleted_at
      ? "trashed"
      : null;
  const isHistorical = Boolean(historicalState);

  return (
    <>
      <Helmet>
        <title>
          Contract of Service Profile | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="employee-profile">
        {isHistorical && (
          <HistoricalRecordBanner
            state={historicalState}
            stateAt={
              historicalInfo?.state_at ||
              employee.archived_at ||
              employee.trashed_at ||
              employee.deleted_at
            }
            stateActor={historicalInfo?.state_actor}
          />
        )}
        {/* =================================================
            PROFILE HEADER (back tab sits on the card's
            top-right edge, same as the employee profile)
        ================================================= */}

        <ContractServiceProfileHeader
          fullName={fullName}
                    firstName={toUpperName(employee?.first_name)}
          middleName={toUpperName(employee?.middle_name)}
          lastName={toUpperName(employee?.last_name)}
          suffixName={formatSuffix(employee?.suffix_name)}
          statusText={employee.employment_status_name}
          hiredText={
            employee.engagement_date
              ? `Hired: ${formatDisplayDate(employee.engagement_date) || employee.engagement_date}`
              : ""
          }
          actionsDisabled={Boolean(editingBox)}
          historical={isHistorical}
          tags={employee.tags || []}
          personnelId={employee.employee_id ?? employee.personnel_id}
          onTagsChange={(nextTags) =>
            setEmployee((previous) =>
              previous ? { ...previous, tags: nextTags } : previous,
            )
          }
          onGenerateCertificate={handleGenerateCertificate}
          onOpenExport={() => setShowExportPreview(true)}
          onManageContract={() => setShowManageContract(true)}
          onArchive={handleArchive}
          onDelete={handleDelete}
          onBack={goBack}
          backLabel={backLabel}
        />

        {/* =================================================
            PROFILE TABS — the same tab bar the employee profile uses
        ================================================= */}

        <ProfileTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          tabs={CONTRACT_PROFILE_TABS}
        />

        {/* =================================================
            PERSONAL INFORMATION TAB
        ================================================= */}

        {activeTab === "personal" && (
        <div className="personal-info-content">
          <div className="profile-grid">
            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <InfoCard
              title="Personal Information"
              className="personal-info-card"
              actions={
                !isHistorical && !isBoxEditing("personal") && !isBoxEditing("contact") && (
                  <button type="button" className="box-edit-btn" onClick={() => handleBoxEdit("personal")} disabled={savingBox || !canEditContract}>
                    <Pencil size={13} strokeWidth={2.2} /> Edit
                  </button>
                )
              }
            >
                <>
                  <EditableRow readOnly label="Full Name">
                    {fullName || <NotSpecified />}
                  </EditableRow>

                  {employee.sex === "Female" && employee.civil_status === "Married" && (
                    <EditableRow readOnly label="Maiden Name">
                      {[employee?.maiden_first_name, employee?.maiden_middle_name, employee?.maiden_last_name].filter(Boolean).join(" ") ? toUpperName([employee?.maiden_first_name, employee?.maiden_middle_name, employee?.maiden_last_name].filter(Boolean).join(" ")) : <NotSpecified />}
                    </EditableRow>
                  )}

                  <EditableRow readOnly label="Sex">
                    {displayValue("sex")}
                  </EditableRow>

                  <EditableRow readOnly label="Date of Birth">
                    {displayDate("date_of_birth")}
                  </EditableRow>

                  <EditableRow readOnly label="Birthplace">
                    {displayValue("birthplace")}
                  </EditableRow>

                  <EditableRow readOnly label="Civil Status">
                    {displayValue("civil_status")}
                  </EditableRow>

                  <EditableRow readOnly label="Citizenship">
                    {displayValue("citizenship")}
                  </EditableRow>

                  <EditableRow readOnly label="TIN ID">
                    {displayTin()}
                  </EditableRow>

                  <EditableRow readOnly label="Eligibility">
                    {displayValue("eligibility")}
                  </EditableRow>
                </>
            </InfoCard>

          {/* =================================================
              CONTRACT INFORMATION
          ================================================= */}

            <InfoCard
              title="Contract Information"
              className="personal-info-card"
            >
              <InfoRow
                label="Contract ID Number"
                value={employee.contract_information_id || employee.employee_id}
              />

              <InfoRow
                label="Position"
                value={displayValue("position")}
              />

              {/* EditableRow (not InfoRow) — it owns the active/saving/edit
                  handlers and renders children (the DatePicker or the value)
                  for this row. InfoRow ignored both, so the date always fell
                  back to the missing-value placeholder. */}
              <InfoRow
                label="Date Hired"
                value={displayContractDate(contractEngagementDate)}
              />

              <InfoRow
                label="End of Contract"
                value={displayContractDate(contractSeparationDate)}
              />

              <InfoRow
                label="Status"
                value={displayValue("employment_status_name")}
              />

              <InfoRow
                label="Reason for Separation"
                value={displayValue("separation_cause")}
              />
            </InfoCard>

          {/* =================================================
              CONTACT INFORMATION
          ================================================= */}

            <InfoCard
              className="personal-info-card"
              title="Contact Information"
              actions={
                !isHistorical && !isBoxEditing("personal") && !isBoxEditing("contact") && (
                  <button type="button" className="box-edit-btn" onClick={() => handleBoxEdit("contact")} disabled={savingBox || !canEditContract}>
                    <Pencil size={13} strokeWidth={2.2} /> Edit
                  </button>
                )
              }
            >
                <>
                  <EditableRow readOnly label="Email" hideActions active={false} saving={savingBox}>
                    <span className="plain-case">{displayValue("email")}</span>
                  </EditableRow>

                  <EditableRow readOnly label="Phone Number" hideActions active={false} saving={savingBox}>
                    {displayValue("contact_number")}
                  </EditableRow>

                  <EditableRow readOnly label="Residential Address" hideActions active={false} saving={savingBox}>
                    {displayValue("residential_address")}
                  </EditableRow>
                </>
            </InfoCard>
          </div>
        </div>
        )}

        {(isBoxEditing("personal") || isBoxEditing("contact")) &&
          createPortal(
            <>
              <style>{`
                @keyframes cosModalOverlayIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes cosModalIn { from { opacity: 0; transform: translateY(16px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
              `}</style>
            <div
              className="confirm-overlay"
              style={{ animation: "cosModalOverlayIn 0.2s ease" }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget && !savingBox && !hasUnsavedBoxChanges()) handleBoxCancel();
              }}
            >
              <div
                className="info-card personal-info-card"
                style={{ maxWidth: "520px", width: "100%", animation: "cosModalIn 0.25s ease" }}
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
                    <button
                      type="button"
                      className="box-cancel-btn"
                      onClick={handleBoxCancel}
                      disabled={savingBox}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="box-save-btn"
                      onClick={() => handleBoxSave(isBoxEditing("personal") ? "personal" : "contact")}
                      disabled={savingBox}
                    >
                      {savingBox ? "Saving…" : "Save Changes"}
                    </button>
                  </div>
                </div>
                <div className="info-card-body" style={{ maxHeight: "60vh", overflowY: "auto", paddingRight: "4px", padding: "14px 18px" }}>
                  <PersonalInfoForm
                    values={
                      isBoxEditing("personal") ? personalDraft : contactDraft
                    }
                    onChange={
                      isBoxEditing("personal")
                        ? updatePersonalField
                        : updateContactField
                    }
                    errors={
                      isBoxEditing("personal") ? personalErrors : contactErrors
                    }
                    fields={
                      isBoxEditing("personal")
                        ? CONTRACT_PERSONAL_FIELDS
                        : CONTRACT_CONTACT_FIELDS
                    }
                  />
                </div>
              </div>
            </div>
            </>,
            document.body,
          )}

        {/* =================================================
            CONTRACT HISTORY TAB — every contract period this
            personnel has held, chronological. The latest row is
            the current contract (unless it was closed).
        ================================================= */}

        {activeTab === "history" && (
          <div className="personal-info-content">
            <InfoCard
              className="contract-history-card"
              title={
                <span className="contract-history-title">
                  <History size={15} strokeWidth={2.2} aria-hidden="true" />
                  Contract Records
                </span>
              }
            >
              {historyError ? (
                <LoadStateMessage
                  variant="error"
                  title="Couldn't load contract records"
                  detail={historyError}
                />
              ) : historyRecords === null ? (
                <LoadStateMessage variant="loading" title="Loading contract records..." />
              ) : (
                <>
                  {!isHistorical && selectedHistoryIds.length > 0 && (
                    <div className="service-bulk-bar contract-history-bulk-bar">
                      <span className="service-bulk-count">
                        {selectedHistoryIds.length} selected
                      </span>
                      <div className="service-bulk-actions">
                        <button
                          type="button"
                          className="service-bulk-clear"
                          onClick={() => setSelectedHistoryIds([])}
                          disabled={deletingHistory}
                        >
                          Clear selection
                        </button>
                        <button
                          type="button"
                          className="service-bulk-delete"
                          onClick={async () => {
                            const passcode = await requireAuth(
                              "delete the selected contract records",
                            );
                            if (!passcode) return;
                            historyPasscodeRef.current = passcode;
                            setHistoryDeleteOpen(true);
                          }}
                          disabled={deletingHistory}
                        >
                          <Trash2 size={15} />
                          Delete Selected
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="service-table-wrapper contract-history-wrapper">
                  <table className="service-table contract-history-table">
                    <colgroup>
                      <col className="service-col-select" />
                      <col className="contract-history-col-number" />
                      <col className="contract-history-col-date" />
                      <col className="contract-history-col-end" />
                      <col className="contract-history-col-remarks" />
                      <col className="contract-history-col-actions" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th rowSpan="2" className="service-col-select">
                          <span className="service-checkbox-wrap">
                            <input
                              type="checkbox"
                              className="service-row-checkbox"
                              checked={
                                historyRecords.length > 0 &&
                                historyRecords.every((record) =>
                                  selectedHistoryIds.includes(record.record_id),
                                )
                              }
                              onChange={toggleAllHistoryRecords}
                              disabled={isHistorical || deletingHistory || historyRecords.length === 0}
                              aria-label="Select all contract records"
                            />
                            {historyRecords.length > 0 &&
                              historyRecords.every((record) =>
                                selectedHistoryIds.includes(record.record_id),
                              ) && <CheckboxCheckIcon />}
                          </span>
                        </th>
                        {/* Spans the four labelled columns so the actions
                            header stays in the last column. Without it the
                            actions cell would take the row-number column and
                            shift every label one column to the right. */}
                        <th
                          colSpan="4"
                          aria-hidden="true"
                          className="contract-history-header-spacer"
                        />
                        <th
                          rowSpan="2"
                          className="service-actions-header contract-history-col-actions"
                          aria-label="Row actions"
                        />
                      </tr>
                      <tr>
                        <th scope="col" className="contract-history-col-number" data-history-column>
                          No.
                        </th>
                        <th scope="col" className="contract-history-col-date" data-history-column>
                          Date Hired
                        </th>
                        <th scope="col" className="contract-history-col-end" data-history-column>
                          Date of Separation / End of Contract
                        </th>
                        <th scope="col" className="contract-history-col-remarks" data-history-column>
                          Reason / Remarks
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyRecords.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="contract-history-empty">
                            No contract records yet.
                          </td>
                        </tr>
                      ) : (
                        historyRecords.map((record, index) => {
                          // Same values the table always showed, with the current
                          // term labelled rather than left implicit.
                          const isCurrent = Boolean(Number(record.is_current));
                          const isEditing = editingHistoryId === record.record_id;
                          const remark = record.remark || (isCurrent ? "Current Contract" : "—");
                          const remarkTone =
                            /^current contract$/i.test(remark)
                              ? "current"
                              : /^renewed$/i.test(remark)
                                ? "renewed"
                              : /^original contract$/i.test(remark)
                                ? "original"
                                : remark === "—"
                                  ? "empty"
                                  : "neutral";

                          return (
                            <tr
                              key={record.record_id}
                              className={[
                                "contract-history-row",
                                isCurrent && "contract-history-row-current",
                                isEditing && "service-record-editing",
                                selectedHistoryIds.includes(record.record_id) &&
                                  "contract-history-row-selected",
                              ].filter(Boolean).join(" ")}
                              onContextMenu={(event) => openHistoryContextMenu(event, record)}
                            >
                              <td className="service-select-cell">
                                {isEditing ? null : (
                                  <span className="service-checkbox-wrap">
                                    <input
                                      type="checkbox"
                                      className="service-row-checkbox"
                                      checked={selectedHistoryIds.includes(record.record_id)}
                                      onChange={() => toggleHistorySelection(record.record_id)}
                                      disabled={isHistorical || deletingHistory}
                                      aria-label={`Select contract record ${index + 1}`}
                                    />
                                    {selectedHistoryIds.includes(record.record_id) && (
                                      <CheckboxCheckIcon />
                                    )}
                                  </span>
                                )}
                              </td>
                              <td className="contract-history-col-number">
                                <span className="service-row-number">{index + 1}</span>
                              </td>
                              <td className="contract-history-col-date">
                                {displayContractDate(record.date_from)}
                              </td>
                              <td className="contract-history-col-date">
                                {record.date_to
                                  ? displayContractDate(record.date_to)
                                  : "Present"}
                              </td>
                              <td className="contract-history-col-remarks">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    value={historyEditValues?.separation_cause ?? ""}
                                    onChange={(event) =>
                                      updateHistoryField(
                                        "separation_cause",
                                        event.target.value,
                                      )
                                    }
                                    placeholder="Reason / Remarks"
                                  />
                                ) : remarkTone === "empty" ? (
                                  <span className="contract-history-remark-empty">
                                    {remark}
                                  </span>
                                ) : (
                                  <span
                                    className={
                                      "contract-history-badge contract-history-badge-" +
                                      remarkTone
                                    }
                                  >
                                    {remark}
                                  </span>
                                )}
                              </td>
                              <td className="service-record-actions contract-history-col-actions">
                                {isHistorical ? null : isEditing ? (
                                  <div className="service-record-edit-actions">
                                    <button
                                      type="button"
                                      className="service-action-save"
                                      onClick={saveHistoryEdit}
                                      disabled={savingHistory}
                                      title="Save changes"
                                      aria-label="Save changes"
                                    >
                                      <Check size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      className="service-action-cancel"
                                      onClick={cancelHistoryEdit}
                                      disabled={savingHistory}
                                      title="Cancel editing"
                                      aria-label="Cancel editing"
                                    >
                                      <X size={16} />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="service-row-actions">
                                    <button
                                      type="button"
                                      className="service-action-menu"
                                      onClick={(event) => openHistoryMenu(event, record)}
                                      disabled={deletingHistory}
                                      title="More actions"
                                      aria-label="More actions"
                                      aria-haspopup="menu"
                                      aria-expanded={Boolean(
                                        historyMenu && historyMenu.record === record,
                                      )}
                                    >
                                      <Ellipsis size={18} />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  {historyMenu &&
                    createPortal(
                      <div
                        ref={historyMenuRef}
                        className="employee-context-menu"
                        role="menu"
                        style={{
                          position: "fixed",
                          left: historyMenu.x,
                          top: historyMenu.y,
                        }}
                        onClick={(event) => event.stopPropagation()}
                        onContextMenu={(event) => event.preventDefault()}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          disabled={!canEditContractServiceRecord}
                          onClick={async () => {
                            if (!canEditContractServiceRecord) return;
                            const record = historyMenu.record;
                            setHistoryMenu(null);
                            const passcode = await requireAuth("edit this contract record");
                            if (!passcode) return;
                            startHistoryEdit(record);
                          }}
                        >
                          <span className="context-menu-icon">
                            <Pencil size={15} />
                          </span>
                          <span>Edit</span>
                        </button>
                        <div className="context-menu-divider" />
                        <button
                          type="button"
                          role="menuitem"
                          className="context-delete"
                          disabled={!canDeleteContractServiceRecord}
                          onClick={async () => {
                            if (!canDeleteContractServiceRecord) return;
                            const record = historyMenu.record;
                            setHistoryMenu(null);
                            const passcode = await requireAuth(
                              "delete this contract record",
                            );
                            if (!passcode) return;
                            historyPasscodeRef.current = passcode;
                            setHistoryRowDeleteTarget(record);
                          }}
                        >
                          <span className="context-menu-icon">
                            <Trash2 size={15} />
                          </span>
                          <span>Delete</span>
                        </button>
                      </div>,
                      document.body,
                    )}
                  </div>
                </>
              )}
            </InfoCard>
          </div>
        )}

        {/* =================================================
            CERTIFICATE HISTORY TAB — the same component the
            employee profile uses, keyed to this contract record's
            own employee id so only its certificates are listed.
        ================================================= */}

        {activeTab === "certificates" && (
          <CertificateHistory
            employeeId={employee.employee_id}
            employeeName={fullName}
          />
        )}

      </div>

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

      {/* =================================================
          DELETE CONFIRMATION — simple confirm
      ================================================= */}

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Move this contract record to Trash?"
        message={`${fullName || "This contract record"} will be moved to the Trash Bin. The record and its related data will be excluded from all active lists, but you can restore it — or delete it permanently — from there.`}
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        danger
        busy={deletingRecord}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      {/* =====================================================
          ARCHIVE CONFIRMATION — reuses ConfirmDialog (primary,
          non-danger style with its auto archive icon). On failure the
          dialog switches to a danger "Try Again" state.
      ====================================================== */}

      <ConfirmDialog
        open={showArchiveConfirm}
        title={archiveError ? "Failed to archive contract record" : "Archive this contract record?"}
        subject={fullName}
        message={
          archiveError ||
          `${fullName || "This contract record"} will be removed from the active contract list. All records are fully preserved and can be restored from the Archive page.`
        }
        confirmLabel={archiveError ? "Try Again" : "Archive Contract"}
        cancelLabel="Cancel"
        danger={Boolean(archiveError)}
        busy={deletingRecord}
        onConfirm={confirmArchive}
        onCancel={() => setShowArchiveConfirm(false)}
      />

      <ServiceRecordAuthDialog
        open={Boolean(authPrompt)}
        action={authPrompt?.action}
        onVerified={finishAuth}
        onCancel={() => finishAuth(null)}
      />

      <ConfirmDialog
        open={Boolean(historyRowDeleteTarget)}
        title="Delete this contract record?"
        message="This permanently removes the selected contract period from this employee's history. Deleting the current period makes the newest remaining period current. This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={deletingHistory}
        onConfirm={confirmDeleteHistoryRow}
        onCancel={() => {
          historyPasscodeRef.current = "";
          if (!deletingHistory) setHistoryRowDeleteTarget(null);
        }}
      />

      <ArchiveConfirmDialog
        open={historyDeleteOpen}
        count={selectedHistoryIds.length}
        itemLabel="contract record"
        itemLabelPlural="contract records"
        title={`Delete ${selectedHistoryIds.length} contract record${selectedHistoryIds.length === 1 ? "" : "s"}?`}
        bodyText="This permanently removes the selected contract periods from this employee's history. Deleting the current period makes the newest remaining period current. This cannot be undone."
        confirmWord="delete"
        confirmLabel="Delete Selected"
        badgeLabel="Delete"
        busyLabel="Deleting…"
        actionType="delete"
        icon={Trash2}
        busy={deletingHistory}
        onConfirm={confirmDeleteHistory}
        onCancel={() => {
          historyPasscodeRef.current = "";
          if (!deletingHistory) setHistoryDeleteOpen(false);
        }}
      />

      {/* =====================================================
          EXPORT PREVIEW MODAL — the employee profile's export
          modal, showing the document this contract record
          would download.
      ====================================================== */}

{showExportPreview && exportRecord && (
        <ExportPreviewModal
          title="Export Contract Information"
          formats={["pdf", "xlsx"]}
          buildPdf={buildExportPreviewPdf}
          buildXlsxPreview={buildExportPreviewXlsx}
          onDownload={{
            pdf: handleExportContractPDF,
            xlsx: handleExportContractXLSX,
          }}
          onClose={() => setShowExportPreview(false)}
        />
      )}

      {/* =====================================================
          CERTIFICATE OF SERVICE MODAL
      ====================================================== */}

      {/* =====================================================
          MANAGE CONTRACT MODAL — renew the contract or record a
          non-renewal; both save to contract_information and add a
          Contract History entry.
      ====================================================== */}

      {showManageContract && (
        <ManageContractModal
          employee={employee}
          onClose={() => setShowManageContract(false)}
          onComplete={handleManageContractComplete}
        />
      )}

      {certificateValues && (
        <COSCertificateModal
          employeeId={employee.employee_id}
          initialValues={certificateValues}
          onClose={() => setCertificateValues(null)}
        />
      )}

    </>
  );
}
