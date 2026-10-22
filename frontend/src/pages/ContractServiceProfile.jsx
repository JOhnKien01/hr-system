import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft } from "lucide-react";

import ContractServiceProfileHeader from "../components/ContractServiceProfileHeader";
import COSCertificateModal from "../components/COSCertificateModal";
import InfoCard from "../components/InfoCard";
import EditableRow from "../components/EditableRow";
import NotSpecified from "../components/NotSpecified";
import LoadStateMessage from "../components/LoadStateMessage";
import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import DatePicker from "../components/DatePicker";
import SexRadio from "../components/SexRadio";
import AutoGrowTextarea from "../components/AutoGrowTextarea";
import { ComboField } from "../components/FormFields";
import ExportPreviewModal from "../components/ExportPreviewModal";
import { formatDisplayDate } from "../utils/date";
import { sanitizeTin, TIN_MAX_DIGITS } from "../utils/tin";
import {
  contractCsvContent,
  contractExportRecord,
  contractXlsxPreview,
  exportContractProfileCSV,
  exportContractProfilePDF,
  exportContractProfileXLSX,
} from "../utils/employeeExport";

import {
  getContractEmployeeById,
  updateContractEmployee,
} from "../api/contractApi";
import { deleteEmployee } from "../api/employeeApi";
import { archiveEmployee } from "../api/recordStateApi";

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

  const loadContractEmployee = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await getContractEmployeeById(employeeId);
      setEmployee(data);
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
      // portal overlay (dialogs, success modal, date picker popup).
      if (
        target.closest(".editable-row.editing") ||
        target.closest(".date-picker-popup") ||
        target.closest(".confirm-overlay") ||
        target.closest(".success-overlay")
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

    try {
      const editedValues =
        field === "full_name"
          ? {
              first_name: nameDraft.first_name,
              middle_name: nameDraft.middle_name,
              last_name: nameDraft.last_name,
            }
          : { [field]: fieldDraft };

      await updateContractEmployee(employeeId, buildContractPayload(editedValues));

      // Re-fetch so the UI shows the stored (cleaned) values.
      const refreshed = await getContractEmployeeById(employeeId);
      setEmployee(refreshed);

      cancelFieldEdit();

      setSuccessConfig({
        title: "Changes Saved",
        message: "The contract record has been updated successfully.",
        onClose: null,
      });
      setShowSuccessModal(true);
    } catch (err) {
      if (err.fields) {
        // Server-side validation failures carry a fields map —
        // summarize the first message; anything else alerts.
        const firstField = Object.keys(err.fields)[0];
        const firstMessage = firstField
          ? `${firstField}: ${err.fields[firstField]}`
          : "";
        alert(`Failed to save changes: ${firstMessage || err.message}`);
      } else {
        alert(`Failed to save changes: ${err.message}`);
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
  personnel endpoint, then success modal + navigate back.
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

  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successConfig, setSuccessConfig] = useState({ title: "", message: "", onClose: null });

  /* =========================================================
     CERTIFICATE OF SERVICE — opens the COS modal with the
     contract record's values pre-filled; every field stays
     editable there and the record itself never changes.
  ========================================================== */

  const [certificateValues, setCertificateValues] = useState(null);

  const handleGenerateCertificate = () => {
    if (!employee) {
      alert("Contract data is not available.");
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

  const buildExportPreviewCsv = useCallback(
    () => contractCsvContent(exportRecord),
    [exportRecord],
  );

  const buildExportPreviewXlsx = useCallback(
    () => contractXlsxPreview(exportRecord),
    [exportRecord],
  );

  const handleExportContractPDF = () =>
    exportContractProfilePDF(exportRecord);

  const handleExportContractCSV = () =>
    exportContractProfileCSV(exportRecord);

  const handleExportContractXLSX = () =>
    exportContractProfileXLSX(exportRecord);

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

      setSuccessConfig({
        title: "Contract Record Archived",
        message:
          "The contract record has been archived successfully. It is no longer on the active contract list — restore it from the Archive page if needed.",
        onClose: () => navigate("/contract-of-service"),
      });
      setShowSuccessModal(true);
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

      setSuccessConfig({
        title: "Contract Record Deleted",
        message: "The contract record has been deleted successfully.",
        onClose: () => navigate("/contract-of-service"),
      });
      setShowSuccessModal(true);
    } catch (err) {
      alert(`Failed to delete contract record: ${err.message}`);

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

  return (
    <>
      <Helmet>
        <title>
          Contract of Service Profile | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="employee-profile">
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
                    onChange={(e) => setFieldDraft(sanitizeTin(e.target.value))}
                    inputMode="numeric"
                    maxLength={TIN_MAX_DIGITS}
                    placeholder="Enter TIN ID"
                  />
                ) : (
                  displayValue("tin_id")
                )}
              </EditableRow>

              <EditableRow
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
              
               <EditableRow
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
          formats={["pdf", "csv", "xlsx"]}
          buildPdf={buildExportPreviewPdf}
          buildCsvPreview={buildExportPreviewCsv}
          buildXlsxPreview={buildExportPreviewXlsx}
          onDownload={{
            pdf: handleExportContractPDF,
            csv: handleExportContractCSV,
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
          initialValues={certificateValues}
          onClose={() => setCertificateValues(null)}
        />
      )}

      {/* =====================================================
          SHARED SUCCESS MODAL
      ===================================================== */}

      <SuccessModal
        open={showSuccessModal}
        title={successConfig.title}
        message={successConfig.message}
        autoCloseMs={2000}
        onClose={() => {
          if (successConfig.onClose) successConfig.onClose();
          setShowSuccessModal(false);
        }}
      />
    </>
  );
}
