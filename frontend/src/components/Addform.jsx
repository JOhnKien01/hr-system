import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import DatePicker from "../components/DatePicker";
import SexRadio from "../components/SexRadio";
import PlantillaComboField from "../components/PlantillaComboField";
import LoadStateMessage from "../components/LoadStateMessage";
import DraftStatusIndicator from "./DraftStatusIndicator";
import { useDraft } from "../hooks/useDraft";

import Logo from "../assets/Dotr_logo.png";
import { X, AlertCircle } from "lucide-react";
import {
  createEmployee,
  getDropdownOptions,
  getAllEmployees,
  getEmployeeById,
  getServiceRecordHistory,
} from "../api/employeeApi";
import { formatToday } from "../utils/date";
import { philippineToday } from "../utils/contractExpiration";
import { Field, ComboField } from "./FormFields";
import {
  validateField,
  validateForm,
  buildPayload,
  mapServerFieldErrors,
  focusFirstError,
  mobileDigits,
  formatMobileSubscriber,
} from "../utils/validation";
import { showSuccess } from "../utils/toast";
import { formatTinInput } from "../utils/tin";
import {
  toUpperName,
  toUpperText,
  upperOptions,
  upperTextFields,
  upperTextValue,
} from "../utils/nameFormat";

// PH-specific phone field: shows a fixed "+63" prefix and only accepts the
// 10-digit subscriber number after it (starts with 9, e.g. 9171234567).
// Internally stores/reports the full value as "+639XXXXXXXXX" via
// onChange(name, fullValue) so it drops straight into formData.
function PhoneField({ label, name, value, onChange, error, wrapperStyle }) {
  // The "+63" prefix is fixed; the subscriber digits are grouped for reading.
  const digits = mobileDigits(value);

  const formatDisplay = (raw) => {
  // raw = digits only, e.g. "9123456789"
  return formatMobileSubscriber(raw);
};

  const handleInput = (e) => {
    const typed = mobileDigits(e.target.value);
    onChange(name, typed ? `+63${typed}` : "");
  };

  return (
    <label
      className={`field phone-field${
        error ? " field-invalid" : ""
      }${digits ? " phone-field-filled" : ""}`}
      style={wrapperStyle}
    >
      <div className="phone-input-group">
        <span className="phone-prefix">+63</span>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          value={formatDisplay(digits)}
          onChange={handleInput}
          placeholder="912 345 6789"
        />
      </div>
      <span className="field-label phone-field-label">{label}</span>
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}
    </label>
  );
}

const initialFormData = {
  // Plantilla Add-form registration type. New employees need an initial
  // Original Appointment; existing employees inherit theirs from history.
  registrationType: "",
  existingEmployeeId: "",
  appointmentDateFrom: "",
  initialDesignation: "",
  appointmentSalary: "",
  officeEntityDivision: "",

  lastName: "",
  firstName: "",
  middleName: "",
  sex: "",
  civilStatus: "",
  maidenLastName: "",
  maidenFirstName: "",
  maidenMiddleName: "",
  citizenship: "Filipino",
  dateOfBirth: "",
  birthplace: "",
  tin: "",
  eligibility: "",

  // Contact information
  emailAddress: "",
  mobileNumber: "",
  residentialAddress: "",

  // Selecting this drives everything below it
  plantillaId: "",

  // Auto-filled from the selected plantilla item (read-only)
  positionId: "",
  itemSequence: "",
  itemYear: "",
  area_code: "",
  salaryGrade: "",
  areaType: "",
  positionLevel: "",

  // User-entered — the item's pre-loaded step is just a starting default,
  // not necessarily what this hire starts at
  step: "",

  // Auto-filled from the selected plantilla item
  ppaAttribution: "",
  operatingUnit: "",
  placeOfAssignmentId: "",
  employmentStatusId: "",
};

// Same effective-date rule as the backend's currentServiceRecordJoin: an open
// record covering today wins, then the latest started record. Voided rows are
// already filtered out by the history endpoint, but check again defensively.
function latestEffectiveServiceRecord(records = []) {
  const today = philippineToday();
  const valid = records.filter((record) => !record.voided_at && !record.deleted_at);
  const covering = valid.filter(
    (record) => record.date_from <= today && (!record.date_to || record.date_to >= today),
  );
  const started = covering.length
    ? covering
    : valid.filter((record) => record.date_from && record.date_from <= today);
  return (started.length ? started : valid)
    .slice()
    .sort((a, b) => {
      const byDate = String(b.date_from || "").localeCompare(String(a.date_from || ""));
      return byDate || Number(b.service_record_id || 0) - Number(a.service_record_id || 0);
    })[0] || null;
}

function validateAppointmentFields(data) {
  const fields = {};
  if (!data.appointmentDateFrom) {
    fields.appointmentDateFrom = "Original appointment date is required.";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(data.appointmentDateFrom)) {
    fields.appointmentDateFrom = "Enter a valid original appointment date.";
  }
  if (!(data.initialDesignation || "").trim()) {
    fields.initialDesignation = "Initial designation is required.";
  }
  if (!data.employmentStatusId) {
    fields.employmentStatusId = "Employment status is required.";
  }
  if (!(data.appointmentSalary || "").trim()) {
    fields.appointmentSalary = "Salary is required.";
  } else if (!Number.isFinite(Number(String(data.appointmentSalary).replace(/,/g, "").trim()))) {
    fields.appointmentSalary = "Salary must be a valid numeric value.";
  }
  if (!(data.officeEntityDivision || "").trim()) {
    fields.officeEntityDivision = "Office/Entity/Division is required.";
  }
  return fields;
}

export default function AddForm({ onClose, onEmployeeAdded }) {
  const [formData, setFormData] = useState(initialFormData);
  const [dropdowns, setDropdowns] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [optionsError, setOptionsError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [maidenExpanded, setMaidenExpanded] = useState(false);
  const [maidenFirstNameTouched, setMaidenFirstNameTouched] = useState(false);
  const [existingQuery, setExistingQuery] = useState("");
  const [existingResults, setExistingResults] = useState([]);
  const [existingLoading, setExistingLoading] = useState(false);
  const [selectedExisting, setSelectedExisting] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const formDataRef = useRef(initialFormData);
  const latestExistingRecord = selectedExisting
    ? latestEffectiveServiceRecord(selectedExisting.serviceRecords)
    : null;

  useEffect(() => {
    formDataRef.current = formData;
  });

  // Auto-expand the maiden-name section on first load if values already exist
  // (e.g. a restored draft), so saved information is visible for editing.
  useEffect(() => {
    const d = formDataRef.current;
    if (d.maidenLastName || d.maidenFirstName || d.maidenMiddleName) {
      setMaidenExpanded(true);
    }
  }, []);

  // The name-view switch only exists for married employees; otherwise the
  // form stays on Current Name and any previously entered maiden values are
  // preserved in state (rendering-only condition).
  // (Reset is handled in handleComboSelect so we don't call setState in an effect.)

  // Draft tracking identity: the signed-in account (set at login, cleared on
  // logout) — one user never sees another user's draft.
  const [draftUserEmail] = useState(() => localStorage.getItem("hris_actor_email") || "");

  // Auto-save: everything typed here lives on in IndexedDB so a crash or an
  // accidental close keeps the entry. Restoring merges over the blank form so
  // fields a schema change removed simply fall back to defaults.
  const draft = useDraft({
    userEmail: draftUserEmail,
    formKey: "employee-add",
    loadDraftData: () => formDataRef.current,
    applyDraftData: (data) => {
      formDataRef.current = { ...initialFormData, ...upperTextFields(data) };
      setFormData(formDataRef.current);
      if (data.maidenLastName || data.maidenFirstName || data.maidenMiddleName) {
        setMaidenExpanded(true);
      }
      // Treat a restored maiden first name that differs from the current one
      // as manually overridden so it is not clobbered by auto-population.
      setMaidenFirstNameTouched(
        !!data.maidenFirstName && data.maidenFirstName !== data.firstName,
      );
    },
    clearData: () => {
      formDataRef.current = initialFormData;
      setFormData(initialFormData);
    },
  });

  const loadDropdowns = useCallback(async () => {
    setOptionsError(null);

    try {
      const options = await getDropdownOptions();
      setDropdowns(options);
    } catch (err) {
      setOptionsError(err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDropdowns();
  }, [loadDropdowns]);

  const runLiveValidation = (name, data) => {
    if (!attempted) return;
    const source = data || formDataRef.current;
    const message = validateField(name, source[name], { dropdowns });
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[name] = message;
      else delete next[name];
      return next;
    });
  };

  const handleChange = (e) => {
    const { name } = e.target;
    const value = upperTextValue(name, e.target.value);
    let next = { ...formDataRef.current, [name]: value };
    // Maiden First Name inherits the current First Name unless the user
    // has manually overridden it.
    if (name === "firstName" && !maidenFirstNameTouched) {
      next = { ...next, maidenFirstName: value };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (name === "firstName" && !maidenFirstNameTouched) {
      runLiveValidation("maidenFirstName", next);
    }
    if (name === "maidenFirstName") {
      setMaidenFirstNameTouched(true);
    }
  };

  // TIN is dash-formatted as the user types; the formatted value is what's
  // stored/displayed, while validation and the submitted payload work on digits.
  const handleTinChange = (e) => {
    const next = { ...formDataRef.current, tin: formatTinInput(e.target.value) };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation("tin", next);
  };

  const handleComboSelect = (name, val) => {
    let next = { ...formDataRef.current, [name]: val };
    const nowMarried =
      name === "civilStatus" ? val === "Married" : formDataRef.current.civilStatus === "Married";
    const nowFemale = name === "sex" ? val === "Female" : formDataRef.current.sex === "Female";
    if (nowMarried && nowFemale && !maidenFirstNameTouched && !(next.maidenFirstName || "").trim()) {
      next = { ...next, maidenFirstName: toUpperName(next.firstName) };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (nowMarried && nowFemale && (next.maidenFirstName || "").trim()) {
      runLiveValidation("maidenFirstName", next);
    }
  };

  // Selecting a Plantilla Item auto-fills position, item sequence/year,
  // salary grade, area type, position level, and the default
  // operating unit / place of assignment — pulled straight from that
  // item's row in the DB. Step defaults to "1" when a valid item is selected;
  // clearing the selection also resets step.
  const handlePlantillaSelect = (name, value) => {
    const item = dropdowns?.vacantPlantillaItems?.find(
      (v) => String(v.plantilla_id) === String(value),
    );

    const next = {
      ...formDataRef.current,
      plantillaId: value,
      positionId: item?.position_id ?? "",
      itemSequence: item?.item_number ?? "",
      itemYear: item?.plantilla_year ?? "",
      area_code: item?.area_code ?? "",
      salaryGrade: item?.salary_grade_value ?? "",
      areaType: item?.area_type_code ?? "",
      positionLevel: item?.position_level_code ?? "",
      ppaAttribution: item?.p_pa_attribute ?? "",
      operatingUnit: item?.operating_unit_id ?? "",
      placeOfAssignmentId: item?.place_id ?? "",
      step: item ? "1" : "",
    };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation("plantillaId", next);
    runLiveValidation("step", next);
  };

  const handleRegistrationType = (value) => {
    const next = {
      ...formDataRef.current,
      registrationType: value,
      existingEmployeeId: "",
    };
    formDataRef.current = next;
    setFormData(next);
    setSelectedExisting(null);
    setExistingResults([]);
    setReviewing(false);
    setAttempted(false);
    setFieldErrors({});
    setError(null);
    draft.scheduleSave();
  };

  const searchExistingEmployees = async () => {
    const q = existingQuery.trim();
    if (!q) {
      setError("Enter a name or plantilla item number to search.");
      return;
    }
    setExistingLoading(true);
    setError(null);
    try {
      const rows = await getAllEmployees({ q, limit: 20 });
      setExistingResults(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setExistingLoading(false);
    }
  };

  const selectExistingEmployee = async (employee) => {
    const employeeId = employee.employee_id;
    setExistingLoading(true);
    setError(null);
    try {
      const [profile, serviceRecords] = await Promise.all([
        getEmployeeById(employeeId),
        getServiceRecordHistory(employeeId),
      ]);
      setSelectedExisting({ employee: profile, serviceRecords });
      const next = { ...formDataRef.current, existingEmployeeId: employeeId };
      formDataRef.current = next;
      setFormData(next);
      draft.scheduleSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setExistingLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!formDataRef.current.registrationType) {
      setError("Choose Existing Employee or New Employee to continue.");
      return;
    }

    if (formDataRef.current.registrationType === "existing") {
      if (!selectedExisting) {
        setError("Search for and select an existing employee.");
        return;
      }
      if (!latestExistingRecord) {
        setError("The selected employee has no valid Service Record. Have HR resolve their history first.");
        return;
      }
    } else {
      const { fields, isValid } = validateForm(formDataRef.current, { dropdowns });
      const appointmentFields = validateAppointmentFields(formDataRef.current);
      const allFields = { ...fields, ...appointmentFields };
      if (!isValid || Object.keys(appointmentFields).length) {
        setAttempted(true);
        setFieldErrors(allFields);
        setError("Please fix the highlighted fields below.");
        focusFirstError(Object.keys(allFields));
        return;
      }
    }

    setError(null);
    setFieldErrors({});
    setReviewing(true);
  };

  const confirmRegistration = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const isExisting = formDataRef.current.registrationType === "existing";
      const payload = isExisting
        ? {
            registrationType: "existing",
            existingEmployeeId: Number(formDataRef.current.existingEmployeeId),
            employmentType: "Official",
          }
        : buildPayload(formDataRef.current, {
            registrationType: "new",
            employmentType: "Official",
            // The status combo keeps the form's existing key; the OA insert
            // reads the explicit appointment key.
            appointmentEmploymentStatusId: formDataRef.current.employmentStatusId,
          });

      const savedEmployee = await createEmployee(payload);
      // The backend confirmed the registration - reload the list and show a
      // compact toast. The draft's job is done either way.
      await draft.clear();
      showSuccess(
        isExisting ? "Existing employee registration confirmed." : "Employee added with Original Appointment.",
        { key: "employee-add" },
      );
      if (onEmployeeAdded) onEmployeeAdded(savedEmployee);
      onClose();
    } catch (err) {
      setAttempted(true);
      setReviewing(false);
      if (err.fields) {
        setFieldErrors(mapServerFieldErrors(err.fields));
        setError("Please fix the highlighted fields below.");
      } else {
        setError(err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

const [currentTime, setCurrentTime] = useState(
  new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }),
);

useEffect(() => {
  const timer = setInterval(() => {
    setCurrentTime(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );
  }, 1000);

  return () => clearInterval(timer);
}, []);

const today = formatToday();

  if (!dropdowns) {
    return createPortal(
      // Fixed Light Mode: the Add form never follows a dark app theme.
      <div className="overlay force-light-theme" onClick={onClose}>
        <div className="modal" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div className="form-header">
              <button
                type="button"
                className="close-btn"
                onClick={onClose}
                aria-label="Close"
              >
                <X />
              </button>
              <div className="logo-placeholder">
                <img src={Logo} alt="Department of Transportation Logo" />
              </div>
              <div className="date-time-block">
                <span className="date-today">Date: {today}</span>
                <span className="time-today">Time: {currentTime}</span>
              </div>
            </div>
          </div>
          {optionsError ? (
              <LoadStateMessage
                variant="error"
                title="Couldn't load form options"
                detail={optionsError}
              />
            ) : (
              <LoadStateMessage variant="loading" title="Loading form..." />
            )}
        </div>
      </div>,
      document.body,
    );
  }

  const selectedItem = dropdowns.vacantPlantillaItems?.find(
    (v) => String(v.plantilla_id) === String(formData.plantillaId),
  );

  return createPortal(
    // Fixed Light Mode: the Add form never follows a dark app theme.
    <div className="overlay force-light-theme" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div className="form-header">
            <button
              type="button"
              className="close-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X />
            </button>
            <div className="logo-placeholder">
              <img src={Logo} alt="Department of Transportation Logo" />
            </div>
            <div className="date-time-block">
              <span className="date-today">Date: {today}</span>
              <span className="time-today">Time: {currentTime}</span>
            </div>
          </div>
          <h2 className="form-title">Plantilla Employee Add Form</h2>
          <div style={{ textAlign: "center", marginBottom: "6px" }}>
            <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} />
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="modal-body" autoComplete="off">
          {draft.hasRestore && (
            <div className="draft-restore-bar" role="alert">
              <div className="draft-restore-bar__text">
                <strong>Draft found.</strong> You have an unsaved draft. Would
                you like to continue where you left off?
              </div>
              <div className="draft-restore-bar__actions">
                <button type="button" onClick={draft.chooseDiscard}>
                  Discard
                </button>
                <button
                  type="button"
                  className="draft-restore-bar__continue"
                  onClick={draft.chooseRestore}
                >
                  Continue draft
                </button>
              </div>
            </div>
          )}

          {!reviewing && (
          <>
          <section className="form-section registration-type-section">
            <h3>Employee Type</h3>
            <div className="registration-type-grid">
              <button
                type="button"
                className={`registration-type-option${formData.registrationType === "existing" ? " selected" : ""}`}
                aria-pressed={formData.registrationType === "existing"}
                onClick={() => handleRegistrationType("existing")}
              >
                <span className="registration-type-name">Existing Employee</span>
                <span className="registration-type-description">
                  Register an existing agency employee using their recorded employment history.
                </span>
              </button>
              <button
                type="button"
                className={`registration-type-option${formData.registrationType === "new" ? " selected" : ""}`}
                aria-pressed={formData.registrationType === "new"}
                onClick={() => handleRegistrationType("new")}
              >
                <span className="registration-type-name">New Employee</span>
                <span className="registration-type-description">
                  Register a newly appointed employee and record their initial appointment details.
                </span>
              </button>
            </div>
          </section>

          {formData.registrationType === "existing" && (
            <section className="form-section">
              <h3>Find Existing Employee</h3>
              <div className="existing-search">
                <input
                  type="search"
                  value={existingQuery}
                  onChange={(event) => setExistingQuery(event.target.value)}
                  placeholder="Search name or plantilla item no."
                  aria-label="Search existing employee"
                />
                <button
                  type="button"
                  className="existing-search-btn"
                  onClick={searchExistingEmployees}
                  disabled={existingLoading}
                >
                  {existingLoading ? "Searching…" : "Search"}
                </button>
              </div>

              {existingResults.length > 0 && (
                <div className="existing-results">
                  {existingResults.map((employee) => (
                    <button
                      type="button"
                      key={employee.employee_id}
                      className={`existing-result${selectedExisting?.employee?.employee_id === employee.employee_id ? " selected" : ""}`}
                      onClick={() => selectExistingEmployee(employee)}
                    >
                      <span className="existing-result-name">{employee.full_name}</span>
                      <span className="existing-result-meta">
                        {[employee.plantilla_item_no, employee.designation].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {existingResults.length === 0 && !existingLoading && (
                <p className="existing-empty">No matching active employee found.</p>
              )}

              {selectedExisting && (
                <div className="employment-summary">
                  <h4 className="form-subheading">Employee Verification</h4>
                  <div className="review-grid">
                    <div><span>Employee</span><strong>{selectedExisting.employee.full_name}</strong></div>
                    <div><span>TIN</span><strong>{selectedExisting.employee.tin || "—"}</strong></div>
                    <div><span>Plantilla Item</span><strong>{selectedExisting.employee.plantilla_item_no || "—"}</strong></div>
                    <div><span>Position</span><strong>{selectedExisting.employee.position_title || "—"}</strong></div>
                  </div>

                  <h4 className="form-subheading">Latest Valid Service Record</h4>
                  {latestExistingRecord ? (
                    <div className="review-grid">
                      <div><span>Date From</span><strong>{latestExistingRecord.date_from || "—"}</strong></div>
                      <div><span>Designation</span><strong>{latestExistingRecord.designation || "—"}</strong></div>
                      <div><span>Employment Status</span><strong>{latestExistingRecord.status || "—"}</strong></div>
                      <div><span>Salary</span><strong>{latestExistingRecord.salary ?? "—"}</strong></div>
                      <div><span>Step</span><strong>{selectedExisting.employee.step ?? "—"}</strong></div>
                      <div><span>Office / Station</span><strong>{latestExistingRecord.station_name || "—"}</strong></div>
                    </div>
                  ) : (
                    <p className="existing-warning">
                      This employee has no valid Service Record. Have HR resolve their employment history before registering them here.
                    </p>
                  )}
                  <p className="registration-note">
                    No new Original Appointment will be created — employment is inherited from the records above.
                  </p>
                </div>
              )}
            </section>
          )}

          {formData.registrationType === "new" && (
          <>
          <section className="form-section">
            <h3>Personal Information</h3>

            <h4 className="form-subheading">
              Full Name <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <Field
                label="Last Name"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.lastName}
              />
              <Field
                label="First Name"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.firstName}
              />
              <Field
                label="Middle Name"
                name="middleName"
                value={formData.middleName}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.middleName}
              />
            </div>

            {formData.civilStatus === "Married" && formData.sex === "Female" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMaidenExpanded((v) => !v);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    background: "transparent",
                    border: "none",
                    padding: "4px 0",
                    margin: "0 0 8px 0",
                    cursor: "pointer",
                    color: "var(--primary-color)",
                    fontSize: "13px",
                    fontWeight: 500,
                    alignSelf: "flex-start",
                  }}
                >
                  {maidenExpanded
                    ? "− Hide maiden name (Optional)"
                    : "+ Add maiden name (Optional)"}
                </button>

                {maidenExpanded && (
                  <div className="form-row">
                    <Field
                      label="Maiden Last Name"
                      name="maidenLastName"
                      value={formData.maidenLastName}
                      onChange={handleChange}
                      autoComplete="off"
                      maxLength={255}
                      error={fieldErrors.maidenLastName}
                    />
                    <Field
                      label="Maiden First Name"
                      name="maidenFirstName"
                      value={formData.maidenFirstName}
                      onChange={handleChange}
                      autoComplete="off"
                      maxLength={255}
                      error={fieldErrors.maidenFirstName}
                    />
                    <Field
                      label="Maiden Middle Name"
                      name="maidenMiddleName"
                      value={formData.maidenMiddleName}
                      onChange={handleChange}
                      autoComplete="off"
                      maxLength={255}
                      error={fieldErrors.maidenMiddleName}
                    />
                  </div>
                )}
              </>
            )}

            <h4 className="form-subheading">
              Identity <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <SexRadio 
                label="Sex"
                name="sex"
                value={formData.sex}
                onSelect={handleComboSelect}
                error={fieldErrors.sex}
                options={[
                  { value: "Male", label: "Male" },
                  { value: "Female", label: "Female" },
                ]}
              />
              <ComboField
                label="Civil Status"
                name="civilStatus"
                value={formData.civilStatus}
                onSelect={handleComboSelect}
                error={fieldErrors.civilStatus}
                options={upperOptions([
                  { value: "Single", label: "Single" },
                  { value: "Married", label: "Married" },
                  { value: "Widowed", label: "Widowed" },
                  { value: "Separated", label: "Separated" },
                  { value: "Divorced", label: "Divorced" },
                ])}
              />
              <ComboField
                label="Citizenship"
                name="citizenship"
                value={formData.citizenship}
                onSelect={handleComboSelect}
                error={fieldErrors.citizenship}
                options={upperOptions([
                  { value: "Filipino", label: "Filipino" },
                  { value: "Dual Citizenship", label: "Dual Citizenship" },
                  { value: "Foreign National", label: "Foreign National" },
                ])}
              />
            </div>
  
            <div className="form-row">
              <DatePicker
                label="Date of Birth"
                type="date"
                name="dateOfBirth"
                value={formData.dateOfBirth}
                onChange={handleChange}
                error={fieldErrors.dateOfBirth}
                allowClear
                showClearIcon
                defaultDate={new Date("1990, 1, 1")}
              />
              <Field
                label="Birthplace (Optional)"
                name="birthplace"
                value={formData.birthplace}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.birthplace}
              />
              <Field
                label="TIN"
                name="tin"
                value={formData.tin}
                onChange={handleTinChange}
                inputMode="numeric"
                error={fieldErrors.tin}
              />
            </div>

            <h4 className="form-subheading">Contact Information</h4>
            <div className="form-row">
              <Field
                label="Email Address (optional)"
                type="email"
                name="emailAddress"
                value={formData.emailAddress}
                onChange={handleChange}
                autoComplete="off"
                maxLength={254}
                error={fieldErrors.emailAddress}
              />
              <PhoneField
                label="Mobile Number"
                name="mobileNumber"
                value={formData.mobileNumber}
                onChange={handleComboSelect}
                error={fieldErrors.mobileNumber}
              />
            </div>
            <div className="form-row">
              <Field
                label="Residential Address (optional)"
                name="residentialAddress"
                value={formData.residentialAddress}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.residentialAddress}
              />
            </div>

            <h4 className="form-subheading">
              Qualifications & History <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <Field
                label="Eligibility"
                name="eligibility"
                value={formData.eligibility}
                onChange={handleChange}
                maxLength={150}
                error={fieldErrors.eligibility}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Plantilla Information</h3>

            <h4 className="form-subheading">
              Plantilla Item <span className="subheading-required-mark">*</span>
            </h4>
            <div className="form-row">
              <PlantillaComboField
                label="Plantilla Item No."
                name="plantillaId"
                value={formData.plantillaId}
                onSelect={handlePlantillaSelect}
                error={fieldErrors.plantillaId}
                options={upperOptions((dropdowns.vacantPlantillaItems || []).map((v) => ({
                  value: v.plantilla_id,
                  label: `${v.office_code}-${v.position_code}-${v.item_number}-${v.plantilla_year}`,
                })))}
              />
            </div>

            <div className="form-row">
              <Field
                label="Position Title"
                name="positionTitle"
                value={selectedItem ? ` ${toUpperText(selectedItem.position_title)}` : ""}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Salary Grade"
                name="salaryGrade"
                value={formData.salaryGrade}
                readOnly
                disabled
              />
              <Field
                label="Step"
                name="step"
                value={formData.step}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Code"
                name="areaCode"
                value={selectedItem?.area_code ?? ""}
                readOnly
                disabled
              />
              <Field
                label="Area Type"
                name="areaTypeDisplay"
                value={toUpperText(selectedItem?.area_type_name) ?? ""}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Position Level"
                name="positionLevelDisplay"
                value={selectedItem ? toUpperText(selectedItem.position_level_name) : ""}
                readOnly
                disabled
              />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <Field
                label="P/P/A Attribute"
                name="ppaAttribution"
                value={toUpperText(selectedItem?.p_pa_attribute) ?? ""}
                readOnly
                disabled
                error={fieldErrors.ppaAttribution}
              />
              <Field
                label="Operating Unit"
                name="operatingUnit"
                value={toUpperText(selectedItem?.operating_unit_name) ?? ""}
                readOnly
                disabled
                error={fieldErrors.operatingUnit}
              />
            </div>
            <div className="form-row">
              <Field
                label="Place of Assignment"
                name="placeOfAssignmentId"
                value={toUpperText(selectedItem?.plantilla_place_name) ?? ""}
                readOnly
                disabled
                error={fieldErrors.placeOfAssignment}
              />
            </div>
          </section>

          <section className="form-section initial-appointment-section">
            <h3>Initial Appointment Information</h3>
            <p className="registration-note">
              This is the employee&apos;s first agency appointment. It will be saved as their Original Appointment Service Record.
            </p>
            <div className="form-row">
              <DatePicker
                label="Original Appointment Date"
                type="date"
                name="appointmentDateFrom"
                value={formData.appointmentDateFrom}
                onChange={handleChange}
                error={fieldErrors.appointmentDateFrom}
                defaultDate={new Date("2020, 1, 1")}
              />
              <Field
                label="Initial Position / Designation"
                name="initialDesignation"
                value={formData.initialDesignation}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.initialDesignation}
              />
            </div>
            <div className="form-row">
              <ComboField
                label="Employment Status"
                name="employmentStatusId"
                value={formData.employmentStatusId}
                onSelect={handleComboSelect}
                error={fieldErrors.employmentStatusId}
                wrapperStyle={{ flex: "0 1 260px" }}
                options={upperOptions(dropdowns.employmentStatuses.map((s) => ({
                  value: s.employment_status_id,
                  label: s.employment_status_name,
                })))}
              />
              <Field
                label="Salary Amount"
                name="appointmentSalary"
                value={formData.appointmentSalary}
                onChange={handleChange}
                inputMode="decimal"
                autoComplete="off"
                error={fieldErrors.appointmentSalary}
              />
            </div>
            <div className="form-row">
              <Field
                label="Office / Entity / Division"
                name="officeEntityDivision"
                value={formData.officeEntityDivision}
                onChange={handleChange}
                autoComplete="off"
                maxLength={255}
                error={fieldErrors.officeEntityDivision}
              />
            </div>
          </section>
          </>
          )}

          </>
          )}

          {reviewing && (
            <section className="form-section review-section">
              <h3>Review Registration</h3>
              <p className="review-type">
                Registration type: <strong>{formData.registrationType === "existing" ? "Existing Employee" : "New Employee"}</strong>
              </p>

              {formData.registrationType === "existing" ? (
                <>
                  <h4 className="form-subheading">Selected Employee</h4>
                  <div className="review-grid">
                    <div><span>Employee</span><strong>{selectedExisting.employee.full_name}</strong></div>
                    <div><span>Plantilla Item</span><strong>{selectedExisting.employee.plantilla_item_no || "—"}</strong></div>
                  </div>
                  <h4 className="form-subheading">Existing Employment Information</h4>
                  <div className="review-grid">
                    <div><span>Designation</span><strong>{latestExistingRecord?.designation || "—"}</strong></div>
                    <div><span>Employment Status</span><strong>{latestExistingRecord?.status || "—"}</strong></div>
                    <div><span>Salary</span><strong>{latestExistingRecord?.salary ?? "—"}</strong></div>
                    <div><span>Step</span><strong>{selectedExisting.employee.step ?? "—"}</strong></div>
                  </div>
                  <h4 className="form-subheading">Latest Valid Service Record</h4>
                  <div className="review-grid">
                    <div><span>Date From</span><strong>{latestExistingRecord?.date_from || "—"}</strong></div>
                    <div><span>Service Record ID</span><strong>{latestExistingRecord?.service_record_id || "—"}</strong></div>
                  </div>
                  <h4 className="form-subheading">Plantilla Assignment</h4>
                  <div className="review-grid">
                    <div><span>Item</span><strong>{selectedExisting.employee.plantilla_item_no || "—"}</strong></div>
                    <div><span>Position</span><strong>{selectedExisting.employee.position_title || "—"}</strong></div>
                  </div>
                  <p className="registration-note">
                    No new Original Appointment or Service Record will be created.
                  </p>
                </>
              ) : (
                <>
                  <h4 className="form-subheading">Personal Information</h4>
                  <div className="review-grid">
                    <div><span>Name</span><strong>{[formData.lastName, formData.firstName, formData.middleName].filter(Boolean).join(", ")}</strong></div>
                    <div><span>TIN</span><strong>{formData.tin || "—"}</strong></div>
                    <div><span>Sex</span><strong>{formData.sex || "—"}</strong></div>
                    <div><span>Citizenship</span><strong>{formData.citizenship || "—"}</strong></div>
                  </div>
                  <h4 className="form-subheading">Initial Appointment</h4>
                  <div className="review-grid">
                    <div><span>Date</span><strong>{formData.appointmentDateFrom}</strong></div>
                    <div><span>Designation</span><strong>{formData.initialDesignation}</strong></div>
                    <div><span>Employment Status</span><strong>{dropdowns.employmentStatuses.find((s) => String(s.employment_status_id) === String(formData.employmentStatusId))?.employment_status_name || "—"}</strong></div>
                    <div><span>Salary</span><strong>{formData.appointmentSalary}</strong></div>
                    <div><span>Office / Entity / Division</span><strong>{formData.officeEntityDivision}</strong></div>
                    <div><span>Step</span><strong>{formData.step || "1"}</strong></div>
                  </div>
                  <h4 className="form-subheading">Plantilla Assignment</h4>
                  <div className="review-grid">
                    <div><span>Item</span><strong>{selectedItem?.item_number || "—"}</strong></div>
                    <div><span>Position</span><strong>{selectedItem?.position_title || "—"}</strong></div>
                    <div><span>Salary Grade</span><strong>{formData.salaryGrade || "—"}</strong></div>
                    <div><span>Place of Assignment</span><strong>{selectedItem?.plantilla_place_name || "—"}</strong></div>
                  </div>
                  <p className="registration-note review-notice">
                    A new Original Appointment Service Record will be created for this employee.
                  </p>
                </>
              )}
            </section>
          )}

          {optionsError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load form options"
              detail={optionsError}
            />
          ) : error ? (
            <div className="form-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="form-actions">
            {reviewing ? (
              <button
                type="button"
                onClick={() => setReviewing(false)}
                className="cancel-btn"
                disabled={isSubmitting}
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="cancel-btn"
                disabled={isSubmitting}
              >
                Cancel
              </button>
            )}
            {reviewing ? (
              <button
                type="button"
                className="submit-btn"
                onClick={confirmRegistration}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Saving…" : "Confirm & Save"}
              </button>
            ) : (
              <button
                type="submit"
                className="submit-btn"
                disabled={isSubmitting}
              >
                Review
              </button>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
