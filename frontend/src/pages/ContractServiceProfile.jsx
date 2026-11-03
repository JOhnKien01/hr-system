import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, Award, History, Pencil, User } from "lucide-react";

import ContractServiceProfileHeader from "../components/ContractServiceProfileHeader";
import COSCertificateModal from "../components/COSCertificateModal";
import ManageContractModal from "../components/ManageContractModal";
import ProfileTabs from "../components/ProfileTabs";
import CertificateHistory from "../components/CertificateHistory";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import EditableRow from "../components/EditableRow";
import NotSpecified from "../components/NotSpecified";
import LoadStateMessage from "../components/LoadStateMessage";
import ConfirmDialog from "../components/ConfirmDialog";
import HistoricalRecordBanner from "../components/HistoricalRecordBanner";

import DatePicker from "../components/DatePicker";
import PersonalInfoForm from "../components/PersonalInfoForm";
import ExportPreviewModal from "../components/ExportPreviewModal";
import { formatDisplayDate, formatInstantDate } from "../utils/date";
import { dateInputValue } from "../utils/dateInput";
import { formatTinDisplay, normalizeTin } from "../utils/tin";
import { showError, showSuccess, showWarning } from "../utils/toast";
import {
  contractExportRecord,
  contractXlsxPreview,
  exportContractProfilePDF,
  exportContractProfileXLSX,
} from "../utils/employeeExport";

import {
  getContractEmployeeById,
  getContractHistory,
  updateContractEmployee,
} from "../api/contractApi";
import { deleteEmployee } from "../api/employeeApi";
import { archiveEmployee, getEmployeeHistoricalRecord } from "../api/recordStateApi";

import "../styles/pages/EmployeeProfile.css";
import "../styles/pages/ContractServiceProfile.css";

// The contract profile's own tabs.
const CONTRACT_PROFILE_TABS = [
  { key: "personal", label: "Personal Information", icon: User },
  { key: "history", label: "Contract History", icon: History },
  { key: "certificates", label: "Certificate History", icon: Award },
];

// Personal Information fields this record edits, in display order. Keys match
// the PUT /employees/contract/:id payload (tin_id / civil_status / citizenship).
const CONTRACT_PERSONAL_FIELDS = [
  "first_name",
  "middle_name",
  "last_name",
  "sex",
  "date_of_birth",
  "civil_status",
  "citizenship",
  "tin_id",
  "eligibility",
];

<<<<<<< HEAD
<<<<<<< HEAD
// Friendly names for the field-level errors the save endpoint can return.
const FIELD_ERROR_LABELS = {
  tin_id: "TIN",
  civil_status: "Civil status",
  employment_status_name: "Status",
};

// A date input needs the plain YYYY-MM-DD part. Strings are sliced (never run
// through a Date object, which can shift a date-only value by one day); a Date
// value, if the API ever returns one, is read in local calendar terms.
function dateInputValue(value) {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
=======
=======
>>>>>>> 12807a89a2dd49894fb74325953b325f59afb4fc
// Server field names → this form's draft keys, so a validation failure lands
// beside the input that caused it.
const CONTRACT_SERVER_FIELD_MAP = {
  first_name: "first_name",
  middle_name: "middle_name",
  last_name: "last_name",
  sex: "sex",
  date_of_birth: "date_of_birth",
  civil_status: "civil_status",
  citizenship: "citizenship",
  tin_id: "tin_id",
  tin_number: "tin_id",
  eligibility: "eligibility",
};

function mapContractServerErrors(fields = {}) {
  const mapped = {};

  for (const [key, message] of Object.entries(fields)) {
    const target = CONTRACT_SERVER_FIELD_MAP[key];
    if (target) mapped[target] = String(message);
  }
<<<<<<< HEAD
>>>>>>> 5e5654b0b0aa3d20c7209ad959ef4a3d89fb6b98
=======
>>>>>>> 12807a89a2dd49894fb74325953b325f59afb4fc

  return mapped;
}

// Human labels for the per-field save toast.
const FIELD_ERROR_LABELS = {
  first_name: "First name",
  middle_name: "Middle name",
  last_name: "Last name",
  sex: "Sex",
  date_of_birth: "Date of Birth",
  civil_status: "Civil status",
  citizenship: "Citizenship",
  tin_id: "TIN ID",
  eligibility: "Eligibility",
  engagement_date: "Date hired",
  separation_date: "Date of separation",
};

// Contract History tab — how an audit_log action reads in the table.
function contractEventLabel(action) {
  const text = String(action || "");

  if (text.startsWith("renewed")) return "Renewed";
  if (text.includes("not renewed") || text.includes("automatically separated")) {
    return "Not renewed";
  }
  if (text.startsWith("archived")) return "Archived";
  if (text.startsWith("updated")) return "Updated";
  if (text.startsWith("created") || text.startsWith("added")) return "Created";

  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Event";
}

function contractEventTone(action) {
  const label = contractEventLabel(action).toLowerCase();

  if (label === "renewed") return "renewed";
  if (label === "not renewed" || label === "archived") return "ended";

  return "updated";
}

// "October 31, 2026 · 09:15 AM" in Philippine time; unknown values stay
// honest instead of guessing.
function formatContractEventStamp(value) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const time = date.toLocaleTimeString("en-US", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${formatInstantDate(value)} · ${time}`;
}

export default function ContractServiceProfile() {
  const navigate = useNavigate();
  const { employeeId } = useParams();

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

  // "personal" | "history" | "certificates" — only the selected tab's
  // section is rendered; the fetched record itself is never touched.
  const [activeTab, setActiveTab] = useState("personal");

  const loadContractEmployee = useCallback(async () => {
    setLoading(true);
    setError(null);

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

  // Contract History tab — the renew / do-not-renew entries recorded for this
  // contract, loaded when the tab opens and after every saved decision.
  const [contractEvents, setContractEvents] = useState([]);
  const [contractHistoryLoading, setContractHistoryLoading] = useState(false);
  const [contractHistoryError, setContractHistoryError] = useState(null);

  const loadContractHistory = useCallback(async () => {
    setContractHistoryLoading(true);

    try {
      const events = await getContractHistory(employeeId);
      setContractEvents(events);
      setContractHistoryError(null);
    } catch (err) {
      setContractHistoryError(err.message);
    } finally {
      setContractHistoryLoading(false);
    }
  }, [employeeId]);

  const handleManageContractComplete = useCallback(
    async (decision) => {
      // "Do Not Renew" archives the record immediately, so it is gone from the
      // active list — open the Archive, the same destination the Archive
      // action's flow belongs to.
      if (decision === "do_not_renew") {
        navigate("/archive");
        return;
      }

      // Renewal: re-read the record (new dates / type) and its history so the
      // profile and Contract History show exactly what was stored.
      await Promise.all([loadContractEmployee(), loadContractHistory()]);
    },
    [loadContractEmployee, loadContractHistory, navigate],
  );

  useEffect(() => {
    if (activeTab !== "history") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContractHistory();
  }, [activeTab, loadContractHistory]);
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
    sex: employee.sex || "",
    date_of_birth: (employee.date_of_birth || "").slice(0, 10),
    civil_status: employee.civil_status || "",
    citizenship: employee.citizenship || "",
    tin_id: employee.tin_id || "",
    email: employee.email || "",
    contact_number: employee.contact_number || "",
    engagement_date: (employee.engagement_date || "").slice(0, 10),
    separation_date: (employee.separation_date || "").slice(0, 10),
    employment_status_name: employee.employment_status_name || "",
    separation_cause: employee.separation_cause || "",
    position: employee.position || "",
    eligibility: employee.eligibility || "",
    ...overrides,
  });

  // =========================================================
  // PER-BOX BATCH EDITING
  // =========================================================
  const [editingBox, setEditingBox] = useState(null); // 'personal' | 'contract' | 'contact' | null
  const [savingBox, setSavingBox] = useState(false);
  const [personalDraft, setPersonalDraft] = useState(null);
  // Per-field messages shown beneath the Personal Information controls.
  const [personalErrors, setPersonalErrors] = useState({});
  const [contactDraft, setContactDraft] = useState(null);
  const [pendingBoxEdit, setPendingBoxEdit] = useState(null);
  const [showBoxDiscardDialog, setShowBoxDiscardDialog] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate cross-route reset keyed by employee id
    setEditingBox(null);
    setSavingBox(false);
    setPersonalDraft(null);
    setPersonalErrors({});
    setContactDraft(null);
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
        sex: employee.sex || "",
        date_of_birth: (employee.date_of_birth || "").slice(0, 10),
        civil_status: employee.civil_status || "",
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
        sex: employee.sex || "",
        date_of_birth: (employee.date_of_birth || "").slice(0, 10),
        civil_status: employee.civil_status || "",
        citizenship: employee.citizenship || "",
        tin_id: employee.tin_id || "",
        eligibility: employee.eligibility || "",
      });
    } else if (box === "contact") {
      setContactDraft({
        email: employee.email || "",
        contact_number: employee.contact_number || "",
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
    setContactDraft(null);
  };

  // One draft update + clearing that field's message as soon as it changes.
  const updatePersonalField = (field, value) => {
    setPersonalDraft((previous) =>
      previous ? { ...previous, [field]: value } : previous,
    );
    setPersonalErrors((previous) =>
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
          sex: personalDraft.sex,
          date_of_birth: personalDraft.date_of_birth || "",
          civil_status: personalDraft.civil_status,
          citizenship: personalDraft.citizenship,
          tin_id: normalizeTin(personalDraft.tin_id),
          eligibility: personalDraft.eligibility,
        };
      } else if (box === "contact" && contactDraft) {
        overrides = {
          email: contactDraft.email,
          contact_number: contactDraft.contact_number,
        };
      }

      await updateContractEmployee(employeeId, buildContractPayload(overrides));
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

      await updateContractEmployee(employeeId, editedValues);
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

  const handleGenerateCertificate = () => {
    if (!employee) {
      showError("Contract data is not available.", { key: "certificate" });
      return;
    }

    setCertificateValues({
      // Civil title defaults from the stored sex value (the backend only
      // accepts "Male"/"Female"); still editable in the modal.
      namePrefix: employee.sex === "Male" ? "Mr." : "Ms.",

      fullName:
        employee.full_name ||
        [employee.first_name, employee.middle_name, employee.last_name]
          .filter(Boolean)
          .join(" "),

      // Position comes from the record's own Position field — still editable
      // in the modal.
      position: employee.position || "",

      // "Contract of Service" or "Job Order" — the record's own status.
      contractType: employee.employment_status_name || "Contract of Service",

      engagementDate: (employee.engagement_date || "").slice(0, 10),
      separationDate: (employee.separation_date || "").slice(0, 10),

      issuedDate: new Date().toLocaleDateString("en-CA"),

      // Signatory defaults — drawn from these editable values, never
      // hardcoded inside the PDF renderer.
      signatoryName: "AIRA TERRESSA V. BATAC, MBA",
      signatoryPosition: "OIC Chief, Human Resource Management Section",
    });
  };

  const fullName = employee
    ? [employee.first_name, employee.middle_name, employee.last_name]
        .filter(Boolean)
        .join(" ")
    : "";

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

    return value || <NotSpecified />;
  };

  const displayDate = (field) => {
    const value = (employee || {})[field];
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
  if (loading) {
    return (
      <div className="employee-profile">
        <LoadStateMessage variant="loading" title="Loading contract record..." />
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="employee-profile">
        <button
          type="button"
          className="profile-back-button"
          onClick={() => navigate("/contract-of-service")}
        >
          <ArrowLeft size={22} />
          Back to Contract of Service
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
          firstName={employee?.first_name}
          lastName={employee?.last_name}
          statusText={employee.employment_status_name}
          hiredText={
            employee.engagement_date
              ? `Hired ${formatDisplayDate(employee.engagement_date) || employee.engagement_date}`
              : ""
          }
          actionsDisabled={Boolean(editingBox)}
          historical={isHistorical}
          onGenerateCertificate={handleGenerateCertificate}
          onOpenExport={() => setShowExportPreview(true)}
          onManageContract={() => setShowManageContract(true)}
          onArchive={handleArchive}
          onDelete={handleDelete}
          onBack={() => navigate("/contract-of-service")}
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
                !isHistorical && (
                  isBoxEditing("personal") ? (
                    <>
                      <button type="button" className="box-cancel-btn" onClick={handleBoxCancel} disabled={savingBox}>
                        Cancel
                      </button>
<button type="button" className="box-save-btn" onClick={() => handleBoxSave("personal")} disabled={savingBox}>
                        {savingBox ? "Saving…" : "Save Changes"}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="box-edit-btn" onClick={() => handleBoxEdit("personal")} disabled={savingBox}>
                      <Pencil size={13} strokeWidth={2.2} /> Edit
                    </button>
                  )
                )
              }
            >
              {isBoxEditing("personal") && personalDraft ? (
                <PersonalInfoForm
                  values={personalDraft}
                  onChange={updatePersonalField}
                  errors={personalErrors}
                  fields={CONTRACT_PERSONAL_FIELDS}
                />
              ) : (
                <>
                  <EditableRow readOnly label="Full Name">
                    {fullName || <NotSpecified />}
                  </EditableRow>

                  <EditableRow readOnly label="Sex">
                    {displayValue("sex")}
                  </EditableRow>

<<<<<<< HEAD
<<<<<<< HEAD
              <EditableRow
                readOnly={isHistorical}
                label="Date of Birth"
                active={isFieldActive("date_of_birth")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("date_of_birth", dateInputValue(employee.date_of_birth))
                }
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("date_of_birth") ? (
                  <DatePicker
                    name="date_of_birth"
                    value={fieldDraft}
                    onChange={handleDateDraftChange}
                    allowClear
                  />
                ) : (
                  displayDate("date_of_birth")
                )}
              </EditableRow>
=======
                  <EditableRow readOnly label="Date of Birth">
                    {displayDate("date_of_birth")}
                  </EditableRow>
>>>>>>> 5e5654b0b0aa3d20c7209ad959ef4a3d89fb6b98
=======
                  <EditableRow readOnly label="Date of Birth">
                    {displayDate("date_of_birth")}
                  </EditableRow>
>>>>>>> 12807a89a2dd49894fb74325953b325f59afb4fc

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
              )}
            </InfoCard>

          {/* =================================================
              CONTRACT INFORMATION
          ================================================= */}

            <InfoCard title="Contract Information">
              <InfoRow
                label="Contract ID Number"
                value={employee.contract_information_id || employee.employee_id}
              />

              <InfoRow
                label="Position"
                value={displayValue("position")}
              />

              <InfoRow
                label="Date Hired"
                active={isFieldActive("engagement_date")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("engagement_date", dateInputValue(employee.engagement_date))
                }
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("engagement_date") ? (
                  <DatePicker
                    name="engagement_date"
                    value={fieldDraft}
                    onChange={handleDateDraftChange}
                    allowClear
                  />
                ) : (
                  displayDate("engagement_date")
                )}
              </InfoRow>

              <InfoRow
                label="Date of Separation"
                active={isFieldActive("separation_date")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("separation_date", dateInputValue(employee.separation_date))
                }
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("separation_date") ? (
                  <DatePicker
                    name="separation_date"
                    value={fieldDraft}
                    onChange={handleDateDraftChange}
                    allowClear
                  />
                ) : (
                  displayDate("separation_date")
                )}
              </InfoRow>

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
              title="Contact Information"
              actions={
                !isHistorical && (
                  isBoxEditing("contact") ? (
                    <>
                      <button type="button" className="box-cancel-btn" onClick={handleBoxCancel} disabled={savingBox}>
                        Cancel
                      </button>
<button type="button" className="box-save-btn" onClick={() => handleBoxSave("contact")} disabled={savingBox}>
                        {savingBox ? "Saving…" : "Save Changes"}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="box-edit-btn" onClick={() => handleBoxEdit("contact")} disabled={savingBox}>
                      <Pencil size={13} strokeWidth={2.2} /> Edit
                    </button>
                  )
                )
              }
            >
              <EditableRow readOnly label="Email" hideActions active={isBoxEditing("contact")} saving={savingBox}>
                {isBoxEditing("contact") && contactDraft ? (
                  <input type="email" value={contactDraft.email} onChange={(e) => setContactDraft((p) => ({ ...p, email: e.target.value }))} placeholder="Enter email" />
                ) : (
                  displayValue("email")
                )}
              </EditableRow>

              <EditableRow readOnly label="Phone Number" hideActions active={isBoxEditing("contact")} saving={savingBox}>
                {isBoxEditing("contact") && contactDraft ? (
                  <input type="tel" value={contactDraft.contact_number} onChange={(e) => setContactDraft((p) => ({ ...p, contact_number: e.target.value }))} placeholder="Enter phone number" />
                ) : (
                  displayValue("contact_number")
                )}
              </EditableRow>
            </InfoCard>
          </div>
        </div>
        )}

        {/* =================================================
            CONTRACT HISTORY TAB — this contract record's own
            history: date hired, end of contract / separation
            date, and the reason (renewed vs. not renewed).
        ================================================= */}

        {activeTab === "history" && (
          <div className="personal-info-content">
            <InfoCard title="Contract History">
              <div className="contract-history-table-wrapper">
                <table className="contract-history-table">
                  <thead>
                    <tr>
                      <th scope="col">Date Hired</th>
                      <th scope="col">Date of Separation / End of Contract</th>
                      <th scope="col">Reason / Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{displayDate("engagement_date")}</td>
                      <td>
                        {employee.separation_date
                          ? displayDate("separation_date")
                          : "Present"}
                      </td>
                      <td>
                        {employee.separation_cause ||
                          (employee.separation_date ? "—" : "Renewed / Active")}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </InfoCard>

            {/* =================================================
                CONTRACT ACTIONS — every renewal / non-renewal
                recorded for this contract, newest first.
            ================================================= */}

            <InfoCard title="Contract Actions">
              {contractHistoryLoading ? (
                <p className="contract-history-empty">Loading contract actions…</p>
              ) : contractHistoryError ? (
                <p className="contract-history-empty">
                  Could not load contract actions: {contractHistoryError}
                </p>
              ) : contractEvents.length === 0 ? (
                <p className="contract-history-empty">
                  No contract actions recorded yet. Renewing or not renewing this
                  contract adds an entry here.
                </p>
              ) : (
                <div className="contract-history-table-wrapper">
                  <table className="contract-history-table">
                    <thead>
                      <tr>
                        <th scope="col">Date &amp; Time</th>
                        <th scope="col">Event</th>
                        <th scope="col">Details</th>
                        <th scope="col">Recorded By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contractEvents.map((event) => (
                        <tr key={event.history_id}>
                          <td>{formatContractEventStamp(event.created_at)}</td>
                          <td>
                            <span
                              className={`contract-history-event ${contractEventTone(event.action)}`}
                            >
                              {contractEventLabel(event.action)}
                            </span>
                          </td>
                          <td>{event.new_value || event.old_value || "—"}</td>
                          <td>{event.performed_by || "System"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
