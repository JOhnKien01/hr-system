import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft } from "lucide-react";

import ContractServiceProfileHeader from "../components/ContractServiceProfileHeader";
import COSCertificateModal from "../components/COSCertificateModal";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import EditableRow from "../components/EditableRow";
import NotSpecified from "../components/NotSpecified";
import LoadStateMessage from "../components/LoadStateMessage";
import ConfirmDialog from "../components/ConfirmDialog";
import HistoricalRecordBanner from "../components/HistoricalRecordBanner";

import DatePicker from "../components/DatePicker";
import SexRadio from "../components/SexRadio";
import AutoGrowTextarea from "../components/AutoGrowTextarea";
import { ComboField } from "../components/FormFields";
import ExportPreviewModal from "../components/ExportPreviewModal";
import { formatDisplayDate } from "../utils/date";
import { formatTinDisplay, formatTinInput, normalizeTin, TIN_MAX_DIGITS } from "../utils/tin";
import { showError, showSuccess, showWarning } from "../utils/toast";
import {
  contractExportRecord,
  contractXlsxPreview,
  exportContractProfilePDF,
  exportContractProfileXLSX,
} from "../utils/employeeExport";

import {
  getContractEmployeeById,
  updateContractEmployee,
} from "../api/contractApi";
import { deleteEmployee } from "../api/employeeApi";
import { archiveEmployee, getEmployeeHistoricalRecord } from "../api/recordStateApi";

import "../styles/pages/EmployeeProfile.css";
import "../styles/pages/ContractServiceProfile.css";

// Fixed dropdown options (same values the old contract form offered).
const CIVIL_STATUS_OPTIONS = [
  { value: "Single", label: "Single" },
  { value: "Married", label: "Married" },
  { value: "Widowed", label: "Widowed" },
  { value: "Separated", label: "Separated" },
  { value: "Divorced", label: "Divorced" },
];

const CONTRACT_STATUS_OPTIONS = [
  { value: "Job Order", label: "Job Order" },
  { value: "Contract of Service", label: "Contract of Service" },
];

const SEPARATION_CAUSE_OPTIONS = [
  { value: "Resignation", label: "Resignation" },
  { value: "Did Not Renew Contract", label: "Did Not Renew Contract" },
  { value: "Termination", label: "Termination" },
];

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

  /*
  =========================================================
  INLINE FIELD EDITING — same pattern as the employee
  profile: hovering a row reveals a pencil; clicking it
  turns just that row into an editor. Enter or the check
  button saves that single field, Escape or the x button
  cancels.
  =========================================================
  */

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

      await updateContractEmployee(employeeId, buildContractPayload(editedValues));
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
          ? `${firstField}: ${err.fields[firstField]}`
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

  // SexRadio fires onSelect(name, value) — map it into the draft.
  const handleSexDraftSelect = (name, value) => {
    setFieldDraft(value);
  };

  // ComboField fires onSelect(name, value); the draft just carries
  // the selected value.
  const handleComboDraftSelect = (name, value) => {
    setFieldDraft(value);
  };

  // DatePicker fires onChange({ target: { name, value } }).
  const handleDateDraftChange = (e) => {
    setFieldDraft(e.target.value);
  };

  // Enter saves, Escape cancels (for text/date inputs).
  const handleFieldEditorKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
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
          actionsDisabled={Boolean(activeField)}
          historical={isHistorical}
          onGenerateCertificate={handleGenerateCertificate}
          onOpenExport={() => setShowExportPreview(true)}
          onArchive={handleArchive}
          onDelete={handleDelete}
          onBack={() => navigate("/contract-of-service")}
        />

        {/* =================================================
            PROFILE INFORMATION
        ================================================= */}

        <div className="personal-info-content">
          <div className="profile-grid">
            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <InfoCard title="Personal Information">
              <EditableRow
                readOnly={isHistorical}
                label="Full Name"
                active={isNameEditing}
                saving={savingField}
                pencilLabel="Edit name"
                hideLabelWhenEditing
                onActivate={() => handleFieldActivate("full_name")}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleNameEditorKeyDown}
              >
                {isNameEditing ? (
                  <div className="editable-name-inputs">
                    <label className="editable-name-field">
                      <span className="editable-name-label">First Name</span>
                      <input
                        name="first_name"
                        value={nameDraft.first_name}
                        onChange={(e) => handleNameDraftChange("first_name", e.target.value)}
                        aria-label="First name"
                      />
                    </label>
                    <label className="editable-name-field">
                      <span className="editable-name-label">Middle Name</span>
                      <input
                        name="middle_name"
                        value={nameDraft.middle_name}
                        onChange={(e) => handleNameDraftChange("middle_name", e.target.value)}
                        aria-label="Middle name"
                      />
                    </label>
                    <label className="editable-name-field">
                      <span className="editable-name-label">Last Name</span>
                      <input
                        name="last_name"
                        value={nameDraft.last_name}
                        onChange={(e) => handleNameDraftChange("last_name", e.target.value)}
                        aria-label="Last name"
                      />
                    </label>
                  </div>
                ) : (
                  fullName || <NotSpecified />
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Sex"
                active={isFieldActive("sex")}
                saving={savingField}
                onActivate={() => handleFieldActivate("sex", employee.sex)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
              >
                {isFieldActive("sex") ? (
                  <SexRadio
                    name="sex"
                    value={fieldDraft}
                    onSelect={handleSexDraftSelect}
                  />
                ) : (
                  displayValue("sex")
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Date of Birth"
                active={isFieldActive("date_of_birth")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("date_of_birth", (employee.date_of_birth || "").slice(0, 10))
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

              <EditableRow
                readOnly={isHistorical}
                label="Civil Status"
                active={isFieldActive("civil_status")}
                saving={savingField}
                onActivate={() => handleFieldActivate("civil_status", employee.civil_status)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
              >
                {isFieldActive("civil_status") ? (
                  <ComboField
                    label="Civil Status"
                    name="civil_status"
                    value={fieldDraft}
                    onSelect={handleComboDraftSelect}
                    options={CIVIL_STATUS_OPTIONS}
                  />
                ) : (
                  displayValue("civil_status")
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="TIN ID"
                active={isFieldActive("tin_id")}
                saving={savingField}
                onActivate={() => handleFieldActivate("tin_id", employee.tin_id)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("tin_id") ? (
                  <input
                    type="text"
                    value={fieldDraft}
                    onChange={(e) => setFieldDraft(formatTinInput(e.target.value))}
                    inputMode="numeric"
                    maxLength={TIN_MAX_DIGITS + 4}
                    placeholder="Enter TIN ID"
                  />
                ) : (
                  displayTin()
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Eligibility"
                active={isFieldActive("eligibility")}
                saving={savingField}
                onActivate={() => handleFieldActivate("eligibility", employee.eligibility)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleEligibilityEditorKeyDown}
              >
                {isFieldActive("eligibility") ? (
                  <AutoGrowTextarea
                    value={fieldDraft}
                    onChange={(e) => setFieldDraft(e.target.value)}
                    placeholder="Enter eligibility"
                  />
                ) : (
                  displayValue("eligibility")
                )}
              </EditableRow>
            </InfoCard>

          {/* =================================================
              CONTRACT INFORMATION
          ================================================= */}

            <InfoCard title="Contract Information">
              <InfoRow
                label="Contract ID Number"
                value={employee.contract_information_id || employee.employee_id}
              />

               <EditableRow
                readOnly={isHistorical}
                label="Position"
                active={isFieldActive("position")}
                saving={savingField}
                onActivate={() => handleFieldActivate("position", employee.position)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("position") ? (
                  <input
                    type="text"
                    value={fieldDraft}
                    onChange={(e) => setFieldDraft(e.target.value)}
                    placeholder="Enter position"
                  />
                ) : (
                  displayValue("position")
                )}
              </EditableRow>
             
              <EditableRow
                readOnly={isHistorical}
                label="Date Hired"
                active={isFieldActive("engagement_date")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("engagement_date", (employee.engagement_date || "").slice(0, 10))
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
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Date of Separation"
                active={isFieldActive("separation_date")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("separation_date", (employee.separation_date || "").slice(0, 10))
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
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Status"
                active={isFieldActive("employment_status_name")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("employment_status_name", employee.employment_status_name)
                }
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
              >
                {isFieldActive("employment_status_name") ? (
                  <ComboField
                    label="Status"
                    name="employment_status_name"
                    value={fieldDraft}
                    onSelect={handleComboDraftSelect}
                    options={CONTRACT_STATUS_OPTIONS}
                  />
                ) : (
                  displayValue("employment_status_name")
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Reason for Separation"
                active={isFieldActive("separation_cause")}
                saving={savingField}
                onActivate={() =>
                  handleFieldActivate("separation_cause", employee.separation_cause)
                }
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
              >
                {isFieldActive("separation_cause") ? (
                  <ComboField
                    label="Reason for Separation"
                    name="separation_cause"
                    value={fieldDraft}
                    onSelect={handleComboDraftSelect}
                    options={SEPARATION_CAUSE_OPTIONS}
                  />
                ) : (
                  displayValue("separation_cause")
                )}
              </EditableRow>
            </InfoCard>

          {/* =================================================
              CONTACT INFORMATION
          ================================================= */}

            <InfoCard title="Contact Information">
              <EditableRow
                readOnly={isHistorical}
                label="Email"
                active={isFieldActive("email")}
                saving={savingField}
                onActivate={() => handleFieldActivate("email", employee.email)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("email") ? (
                  <input
                    type="email"
                    value={fieldDraft}
                    onChange={(e) => setFieldDraft(e.target.value)}
                    placeholder="Enter email"
                  />
                ) : (
                  displayValue("email")
                )}
              </EditableRow>

              <EditableRow
                readOnly={isHistorical}
                label="Phone Number"
                active={isFieldActive("contact_number")}
                saving={savingField}
                onActivate={() => handleFieldActivate("contact_number", employee.contact_number)}
                onConfirm={handleFieldSave}
                onCancel={cancelFieldEdit}
                onEditorKeyDown={handleFieldEditorKeyDown}
              >
                {isFieldActive("contact_number") ? (
                  <input
                    type="tel"
                    value={fieldDraft}
                    onChange={(e) => setFieldDraft(e.target.value)}
                    placeholder="Enter phone number"
                  />
                ) : (
                  displayValue("contact_number")
                )}
              </EditableRow>
            </InfoCard>
          </div>

          {/* =================================================
              CONTRACT HISTORY — timeline of this contract record:
              date hired, end of contract / separation date, and
              the reason (renewed vs. not renewed).
          ================================================= */}
          <div style={{ marginTop: 16 }}>
            <InfoCard title="Contract History">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "8px 6px", borderBottom: "1px solid var(--border-color)" }}>
                      Date Hired
                    </th>
                    <th style={{ textAlign: "left", padding: "8px 6px", borderBottom: "1px solid var(--border-color)" }}>
                      Date of Separation / End of Contract
                    </th>
                    <th style={{ textAlign: "left", padding: "8px 6px", borderBottom: "1px solid var(--border-color)" }}>
                      Reason / Remarks
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: "8px 6px" }}>{displayDate("engagement_date")}</td>
                    <td style={{ padding: "8px 6px" }}>
                      {employee.separation_date
                        ? displayDate("separation_date")
                        : "Present"}
                    </td>
                    <td style={{ padding: "8px 6px" }}>
                      {employee.separation_cause ||
                        (employee.separation_date ? "—" : "Renewed / Active")}
                    </td>
                  </tr>
                </tbody>
              </table>
            </InfoCard>
          </div>

      </div>
      </div>

      {/* =================================================
          EDIT-AWAY CONFIRMATION
          Shown when the user clicks outside an open field editor.
      ================================================= */}

      <ConfirmDialog
        open={showEditAwayDialog}
        title="Discard changes?"
        message="You have unsaved edits in this field. Discard them, or go back to finish saving."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger={true}
        onConfirm={cancelFieldEdit}
        onCancel={() => setShowEditAwayDialog(false)}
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
