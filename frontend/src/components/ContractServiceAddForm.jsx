import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, AlertCircle } from "lucide-react";
import DraftStatusIndicator from "./DraftStatusIndicator";
import { useDraft } from "../hooks/useDraft";
import DatePicker from "../components/DatePicker";
import Logo from "../assets/Dotr_logo.png";
import SexRadio from "../components/SexRadio";
import { ComboField } from "./FormFields";
import { formatToday, formatDisplayDate } from "../utils/date";


import {
  validateContractField,
  validateContractForm,
  buildContractPayload,
  mapContractServerFieldErrors,
  focusContractError,
} from "../utils/contractValidation";
import { mobileDigits, formatMobileSubscriber } from "../utils/validation";
import { formatTinInput } from "../utils/tin";
import {
  toUpperName,
  upperOptions,
  upperTextFields,
  upperTextValue,
} from "../utils/nameFormat";
import {
  maidenToggleStyle,
  showMaidenName,
  SUFFIX_MAX,
} from "../utils/personnelName";
import { showSuccess, showWarning } from "../utils/toast";
import { createEmployee } from "../api/employeeApi";
import "../styles/components/ContractServiceAddForm.css";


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


// Every COS field the draft must preserve. Kept outside the component so a
// discard can restore the same blank shape the form started with.
const initialContractFormData = {
  first_name: "",
  middle_name: "",
  last_name: "",
  suffix_name: "",

  maiden_first_name: "",
  maiden_middle_name: "",
  maiden_last_name: "",

  sex: "",
  civil_status: "",
  citizenship: "Filipino",
  date_of_birth: "",
  birthplace: "",

  tin_id: "",

  email: "",
  contact_number: "",
  residential_address: "",

  contract_start: "",
  contract_end: "",

  employment_status_name: "",

  position: "",

  eligibility: "",
};

export default function ContractServiceAddForm({
  onClose,
  onSubmit,
}) {
  const [formData, setFormData] = useState(initialContractFormData);

  // The draft loader/saver reads the latest values synchronously, so keep a
  // ref in step with state (same pattern as the Employee Add form).
  const formDataRef = useRef(initialContractFormData);

  useEffect(() => {
    formDataRef.current = formData;
  });


  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [suffixExpanded, setSuffixExpanded] = useState(false);
  const [maidenExpanded, setMaidenExpanded] = useState(false);
  const [maidenFirstNameTouched, setMaidenFirstNameTouched] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    const d = formDataRef.current;
    if (d.suffix_name) setSuffixExpanded(true);
    if (d.maiden_first_name || d.maiden_middle_name || d.maiden_last_name) {
      setMaidenExpanded(true);
    }
  }, []);

  // Draft tracking identity: the signed-in account (set at login, cleared on
  // logout). One user never sees another user's COS draft, and the form key
  // keeps COS drafts separate from Employee Add drafts.
  const [draftUserEmail] = useState(() => localStorage.getItem("hris_actor_email") || "");

  const draft = useDraft({
    userEmail: draftUserEmail,
    formKey: "contract-add",
    loadDraftData: () => formDataRef.current,
    applyDraftData: (data) => {
      const next = { ...initialContractFormData, ...upperTextFields(data) };
      formDataRef.current = next;
      setFormData(next);
      if (next.suffix_name) setSuffixExpanded(true);
      if (next.maiden_first_name || next.maiden_middle_name || next.maiden_last_name) {
        setMaidenExpanded(true);
      }
      setMaidenFirstNameTouched(
        !!next.maiden_first_name && next.maiden_first_name !== next.first_name,
      );
    },
    clearData: () => {
      formDataRef.current = initialContractFormData;
      setFormData(initialContractFormData);
      setSuffixExpanded(false);
      setMaidenExpanded(false);
      setMaidenFirstNameTouched(false);
    },
    emptyData: initialContractFormData,
  });

  // Live re-validation of one field, only after the user has tried to submit
  // (so untouched fields don't scream "required" while the form is fresh).
  const runLiveValidation = (name, data) => {
    if (!attempted) return;
    const message = validateContractField(name, data[name], data);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[name] = message;
      else delete next[name];
      return next;
    });
  };

  // ============================================================
  // NORMAL INPUT CHANGE
  // ============================================================
  const handleChange = (event) => {
    const { name } = event.target;
    const value = upperTextValue(name, event.target.value);

    let next = { ...formDataRef.current, [name]: value };
    if (name === "first_name" && !maidenFirstNameTouched) {
      next = { ...next, maiden_first_name: value };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (name === "first_name" && !maidenFirstNameTouched) {
      runLiveValidation("maiden_first_name", next);
    }
    if (name === "maiden_first_name") {
      setMaidenFirstNameTouched(true);
    }
  };

  // TIN is dash-formatted as the user types; the formatted value is what's
  // stored/displayed, while validation and the submitted payload work on digits.
  const handleTinChange = (event) => {
    const { value } = event.target;

    const next = { ...formDataRef.current, tin_id: formatTinInput(value) };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation("tin_id", next);
  };


  // ============================================================
  // CUSTOM COMPONENT CHANGE
  // Used by SexRadio
  // ============================================================
  const handleComboSelect = (name, value) => {
    let next = { ...formDataRef.current, [name]: value };
    const nowMarried = name === "civil_status" ? value === "Married" : formDataRef.current.civil_status === "Married";
    const nowFemale = name === "sex" ? value === "Female" : formDataRef.current.sex === "Female";
    if (nowMarried && nowFemale && !maidenFirstNameTouched && !(next.maiden_first_name || "").trim()) {
      next = { ...next, maiden_first_name: toUpperName(next.first_name) };
    }
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
    if (nowMarried && nowFemale && (next.maiden_first_name || "").trim()) {
      runLiveValidation("maiden_first_name", next);
    }
  };

  // ============================================================
  // SUBMIT — posts to POST /employees with employmentType
  // "Contract". The backend stores the personnel row, contact
  // info, contract dates, and the Job Order / Contract of
  // Service type. Field errors from the server are shown in
  // the form's error banner; onSubmit() is called after a
  // successful create so the page can reload its list.
  // ============================================================
  const handleSubmit = (event) => {
    event.preventDefault();

    setError("");

    // 1) Client-side validation — mirrors the backend rules so most
    // mistakes are caught before the request is ever sent.
    const { fields, isValid } = validateContractForm(formDataRef.current);

    if (!isValid) {
      setAttempted(true);
      setFieldErrors(fields);
      setError("Please fix the highlighted fields below.");
      focusContractError(Object.keys(fields));
      return;
    }

    setError(null);
    setFieldErrors({});
    setReviewing(true);
  };

  const confirmRegistration = async () => {
    setSubmitting(true);
    setError("");

    // Build the canonical employee payload (same shape Addform uses,
    // with the contract-specific date/status fields).
    const payload = buildContractPayload(formDataRef.current);

    try {
      await createEmployee({
        firstName: payload.first_name,
        middleName: payload.middle_name || undefined,
        lastName: payload.last_name,
        suffixName: payload.suffix_name || undefined,
        maidenFirstName: payload.maiden_first_name || undefined,
        maidenMiddleName: payload.maiden_middle_name || undefined,
        maidenLastName: payload.maiden_last_name || undefined,
        sex: payload.sex,
        dateOfBirth: payload.date_of_birth,
        civilStatus: payload.civil_status,
        citizenship: payload.citizenship || undefined,
        tinNumber: payload.tin_id,
        emailAddress: payload.email || undefined,
        mobileNumber: payload.contact_number || undefined,
        residentialAddress: payload.residential_address || undefined,
        employmentType: "Contract",
        engagementDate: payload.contract_start,
        separationDate: payload.contract_end,
        statusName: payload.employment_status_name,
        position: payload.position || undefined,
      });

      // The backend confirmed the create — the draft has served its purpose,
      // so clear it before the page reloads the list.
      await draft.clear();

      // The page re-reads its list from the server (no browser reload and no
      // optimistic row), then a compact toast reports the result — success, or
      // a warning when the record saved but the list could not be refreshed.
      const refreshed = await onSubmit?.();

      if (refreshed === false) {
        showWarning(
          "The record was added, but the list could not be refreshed. Reload the page to see the new record.",
          { key: "contract-add" },
        );
      } else {
        showSuccess("Contract of Service record added successfully.", { key: "contract-add" });
      }
    } catch (err) {
      setAttempted(true);
      setReviewing(false);
      if (err.fields) {
        // Server-side field errors (duplicate TIN, bad option, …) shown
        // inline on the matching inputs.
        setFieldErrors(mapContractServerFieldErrors(err.fields));
        setError("Please fix the highlighted fields below.");
      } else {
        setError(err.message || "Failed to add the contract.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================================
  // CURRENT TIME
  // ============================================================
  const [currentTime, setCurrentTime] = useState(
    new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const today = formatToday();

  // ============================================================
  // FORM
  // ============================================================
  return createPortal(
    // Fixed Light Mode: the Add form never follows a dark app theme.
    <div className="contract-service-overlay force-light-theme" onClick={onClose}>
      <div className="contract-service-modal" onClick={(event) => event.stopPropagation()}>

        {/* =====================================================
            HEADER
        ===================================================== */}
        <div className="contract-service-modal-header">
          <div className="contract-service-form-header">

            <button
              type="button"
              className="contract-service-close-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X />
            </button>

            <div className="contract-service-logo-placeholder">
              <img
                src={Logo}
                alt="Department of Transportation Logo"
              />
            </div>

            <div className="contract-service-date-time-block">
              <span className="contract-service-date-today">
                Date: {today}
              </span>

              <span className="contract-service-time-today">
                Time: {currentTime}
              </span>
            </div>
          </div>

          <h2 className="contract-service-form-title">
            Contract of Service / Job Order
          </h2>

          <div className="contract-service-draft-status">
            <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} />
          </div>
        </div>

        {/* =====================================================
            FORM
        ===================================================== */}
        <form
          onSubmit={handleSubmit}
          className="contract-service-modal-body"
          autoComplete="off"
        >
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
          {/* ===================================================
              PERSONAL INFORMATION
          =================================================== */}
          <section className="contract-service-form-section">
            <h3>Personal Information</h3>

            <h4 className="contract-service-form-subheading">
              Full Name
            </h4>

            <div className="contract-service-form-row">

              {/* LAST NAME */}
              <div className={`contract-service-field${
                fieldErrors.last_name ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="last_name"
                  value={formData.last_name}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  placeholder=" "
                />

                <span className="contract-service-field-label">Last Name</span>

                {fieldErrors.last_name && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.last_name}</span>
                  </span>
                )}
              </div>

                            {/* FIRST NAME */}
              <div className={`contract-service-field${
                fieldErrors.first_name ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="first_name"
                  value={formData.first_name}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  placeholder=" "
                />

                <span className="contract-service-field-label">First Name</span>

                {fieldErrors.first_name && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.first_name}</span>
                  </span>
                )}
              </div>

              {/* MIDDLE NAME */}
              <div className={`contract-service-field${
                fieldErrors.middle_name ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="middle_name"
                  value={formData.middle_name}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  placeholder=" "
                />

                <span className="contract-service-field-label">Middle Name</span>

                {fieldErrors.middle_name && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.middle_name}</span>
                  </span>
                )}
              </div>

            </div>


            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", marginBottom: "8px" }}>
              <button
                type="button"
                style={{ ...maidenToggleStyle, margin: 0 }}
                aria-expanded={suffixExpanded}
                onClick={() => setSuffixExpanded((v) => !v)}
              >
                {suffixExpanded ? "− Hide suffix" : "+ Add suffix (optional)"}
              </button>

              {showMaidenName(formData) && (
                <button
                  type="button"
                  style={{ ...maidenToggleStyle, margin: 0 }}
                  aria-expanded={maidenExpanded}
                  onClick={() => setMaidenExpanded((v) => !v)}
                >
                  {maidenExpanded ? "− Hide maiden name" : "+ Add maiden name (optional)"}
                </button>
              )}
            </div>

            {suffixExpanded && (
              <div className="contract-service-form-row">
                <div className={`contract-service-field${fieldErrors.suffix_name ? " field-invalid" : ""}`}>
                  <input
                    type="text"
                    name="suffix_name"
                    value={formData.suffix_name}
                    onChange={handleChange}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" && e.target.value) {
                        e.preventDefault();
                        handleChange({ target: { name: "suffix_name", value: "" } });
                      }
                    }}
                    autoComplete="off"
                    maxLength={SUFFIX_MAX}
                    placeholder=" "
                  />
                  <span className="contract-service-field-label">Suffix</span>
                  {fieldErrors.suffix_name && (
                    <span className="field-error-icon" tabIndex={0}>
                      <AlertCircle size={16} />
                      <span className="field-error-tooltip">{fieldErrors.suffix_name}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {showMaidenName(formData) && maidenExpanded && (
              <div className="contract-service-form-row">
                <div className={`contract-service-field${fieldErrors.maiden_last_name ? " field-invalid" : ""}`}>
                  <input type="text" name="maiden_last_name" value={formData.maiden_last_name} onChange={handleChange} autoComplete="off" maxLength={255} placeholder=" " />
                  <span className="contract-service-field-label">Maiden Last Name</span>
                  {fieldErrors.maiden_last_name && (
                    <span className="field-error-icon" tabIndex={0}>
                      <AlertCircle size={16} />
                      <span className="field-error-tooltip">{fieldErrors.maiden_last_name}</span>
                    </span>
                  )}
                </div>
                <div className={`contract-service-field${fieldErrors.maiden_first_name ? " field-invalid" : ""}`}>
                  <input type="text" name="maiden_first_name" value={formData.maiden_first_name} onChange={handleChange} autoComplete="off" maxLength={255} placeholder=" " />
                  <span className="contract-service-field-label">Maiden First Name</span>
                  {fieldErrors.maiden_first_name && (
                    <span className="field-error-icon" tabIndex={0}>
                      <AlertCircle size={16} />
                      <span className="field-error-tooltip">{fieldErrors.maiden_first_name}</span>
                    </span>
                  )}
                </div>
                <div className={`contract-service-field${fieldErrors.maiden_middle_name ? " field-invalid" : ""}`}>
                  <input type="text" name="maiden_middle_name" value={formData.maiden_middle_name} onChange={handleChange} autoComplete="off" maxLength={255} placeholder=" " />
                  <span className="contract-service-field-label">Maiden Middle Name</span>
                  {fieldErrors.maiden_middle_name && (
                    <span className="field-error-icon" tabIndex={0}>
                      <AlertCircle size={16} />
                      <span className="field-error-tooltip">{fieldErrors.maiden_middle_name}</span>
                    </span>
                  )}
                </div>
              </div>
            )}
            {/* =================================================
    IDENTITY
================================================= */}

<h4 className="contract-service-form-subheading">
  Identity
</h4>

<div className="contract-service-form-row">

  {/* SEX */}
  <SexRadio
    label="Sex"
    name="sex"
    value={formData.sex}
    onSelect={handleComboSelect}
    error={fieldErrors.sex}
    options={[
      {
        value: "Male",
        label: "Male",
      },
      {
        value: "Female",
        label: "Female",
      },
    ]}
  />

  {/* CIVIL STATUS */}              <ComboField
                label="Civil Status"
                name="civil_status"
                value={formData.civil_status}
                onSelect={handleComboSelect}
                error={fieldErrors.civil_status}
                options={upperOptions([
      { value: "Single", label: "Single" },
      { value: "Married", label: "Married" },
      { value: "Widowed", label: "Widowed" },
      { value: "Separated", label: "Separated" },
      { value: "Divorced", label: "Divorced" },
    ])}
  />

  {/* CITIZENSHIP */}              <ComboField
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

            {/* =================================================
                DATE OF BIRTH
            ================================================= */}
            <div className="contract-service-form-row">

              <div className={`contract-service-dob-field${
                fieldErrors.date_of_birth ? " field-invalid" : ""
              }`}>
                <DatePicker
                  label="Date of Birth"
                  type="date"
                  name="date_of_birth"
                  value={formData.date_of_birth}
                  onChange={handleChange}
                  error={fieldErrors.date_of_birth}
                  showClearIcon
                />
              </div>

              <div className={`contract-service-field${
                fieldErrors.birthplace ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="birthplace"
                  value={formData.birthplace}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  placeholder=" "
                />

                <span className="contract-service-field-label">Birthplace (Optional)</span>

                {fieldErrors.birthplace && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.birthplace}</span>
                  </span>
                )}
              </div>

              <div className={`contract-service-field${
                fieldErrors.tin_id ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="tin_id"
                  value={formData.tin_id}
                  onChange={handleTinChange}
                  inputMode="numeric"
                  placeholder=" "
                />

                <span className="contract-service-field-label">TIN</span>

                {fieldErrors.tin_id && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.tin_id}</span>
                  </span>
                )}
              </div>

            </div>

            {/* =================================================
                CONTACT INFORMATION
            ================================================= */}
            <div className="contract-service-form-row">

              <div className={`contract-service-field${
                fieldErrors.email ? " field-invalid" : ""
              }`}>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={254}
                  placeholder=" "
                />

                <span className="contract-service-field-label">Email Address (optional)</span>

                {fieldErrors.email && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.email}</span>
                  </span>
                )}
              </div>

              {/* CONTACT NUMBER */}
              <div className="contract-service-field">
                <PhoneField
                  label="Mobile Number"
                  name="contact_number"
                  value={formData.contact_number}
                  onChange={handleComboSelect}
                  error={fieldErrors.contact_number}
                />
              </div>

            </div>

            <div className="contract-service-form-row">
              <div className={`contract-service-field${
                fieldErrors.residential_address ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="residential_address"
                  value={formData.residential_address}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={255}
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  Residential Address (optional)
                </span>

                {fieldErrors.residential_address && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">
                      {fieldErrors.residential_address}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </section>


  
          {/* ===================================================
              CONTRACT INFORMATION
          =================================================== */}
          <section className="contract-service-form-section">
            <h3>Contract Information</h3>

            {/* POSITION */}
            <div className="contract-service-form-row">

              <div className={`contract-service-field${
                fieldErrors.position ? " field-invalid" : ""
              }`}>
                <input
                  type="text"
                  name="position"
                  value={formData.position}
                  onChange={handleChange}
                  placeholder=" "
                  maxLength={255}
                />

                <span className="contract-service-field-label">
                  Position Title
                </span>

                {fieldErrors.position && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">
                      {fieldErrors.position}
                    </span>
                  </span>
                )}
              </div>

            </div>

            {/* EMPLOYMENT STATUS */}
            <div className="contract-service-form-row">

              <ComboField
                label="Employment Status"
                name="employment_status_name"
                value={formData.employment_status_name}
                onSelect={handleComboSelect}
                error={fieldErrors.employment_status_name}
                options={upperOptions([
                  { value: "Job Order", label: "Job Order" },
                  { value: "Contract of Service", label: "Contract of Service" },
                ])}
              />

            </div>

            {/* CONTRACT DATES */}
            <div className="contract-service-form-row">

              <DatePicker
                label="Contract Start"
                type="date"
                name="contract_start"
                value={formData.contract_start}
                onChange={handleChange}
                error={fieldErrors.contract_start}
              />

              <DatePicker
                label="Contract End"
                type="date"
                name="contract_end"
                value={formData.contract_end}
                onChange={handleChange}
                error={fieldErrors.contract_end}
              />

            </div>

            {/* ELIGIBILITY */}
            <div className="contract-service-form-row">

              <label
                className={`field${
                  fieldErrors.eligibility ? " field-invalid" : ""
                }`}
              >
                <input
                  type="text"
                  name="eligibility"
                  value={formData.eligibility}
                  onChange={handleChange}
                  placeholder=" "
                  maxLength={150}
                />
                <span className="field-label">Eligibility</span>
                {fieldErrors.eligibility && (
                  <span className="field-error-icon" tabIndex={0}>
                    <AlertCircle size={16} />
                    <span className="field-error-tooltip">{fieldErrors.eligibility}</span>
                  </span>
                )}
              </label>

            </div>
          </section>
          </>
          )}

          {reviewing && (
            <section className="contract-service-form-section review-section">
              <h3>Review Registration</h3>
              <h4 className="contract-service-form-subheading">Personal Information</h4>
              <div className="review-grid">
                <div><span>Name</span><strong>{[formData.last_name, [formData.first_name, formData.middle_name, formData.suffix_name].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</strong></div>
                {(formData.maiden_last_name || formData.maiden_first_name || formData.maiden_middle_name) && (
                  <div><span>Maiden Name</span><strong>{[formData.maiden_last_name, formData.maiden_first_name, formData.maiden_middle_name].filter(Boolean).join(" ") || "—"}</strong></div>
                )}
                <div><span>Sex</span><strong>{formData.sex || "—"}</strong></div>
                <div><span>Civil Status</span><strong>{formData.civil_status || "—"}</strong></div>
                <div><span>Citizenship</span><strong>{formData.citizenship || "—"}</strong></div>
                <div><span>Date of Birth</span><strong>{formData.date_of_birth ? formatDisplayDate(formData.date_of_birth) : "—"}</strong></div>
                {formData.birthplace && (
                  <div><span>Birthplace</span><strong>{formData.birthplace}</strong></div>
                )}
                <div><span>TIN</span><strong>{formData.tin_id || "—"}</strong></div>
                {formData.email && (
                  <div><span>Email Address</span><strong>{formData.email}</strong></div>
                )}
                {formData.contact_number && (
                  <div><span>Mobile Number</span><strong>{formData.contact_number}</strong></div>
                )}
                {formData.residential_address && (
                  <div><span>Residential Address</span><strong>{formData.residential_address}</strong></div>
                )}
              </div>
              <h4 className="contract-service-form-subheading">Contract Information</h4>
              <div className="review-grid">
                <div><span>Position</span><strong>{formData.position || "—"}</strong></div>
                <div><span>Employment Status</span><strong>{formData.employment_status_name || "—"}</strong></div>
                <div><span>Contract Start</span><strong>{formData.contract_start ? formatDisplayDate(formData.contract_start) : "—"}</strong></div>
                <div><span>Contract End</span><strong>{formData.contract_end ? formatDisplayDate(formData.contract_end) : "—"}</strong></div>
                {formData.eligibility && (
                  <div><span>Eligibility</span><strong>{formData.eligibility}</strong></div>
                )}
              </div>
            </section>
          )}

          {/* ===================================================
              ERROR
          =================================================== */}
          {error && (
            <div className="contract-service-form-error">
              <AlertCircle size={18} />

              <span>
                {error}
              </span>
            </div>
          )}

          {/* ===================================================
              ACTIONS
          =================================================== */}
          <div className="contract-service-form-actions">

            {reviewing ? (
              <button
                type="button"
                onClick={() => setReviewing(false)}
                className="contract-service-cancel-btn"
                disabled={submitting}
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="contract-service-cancel-btn"
                disabled={submitting}
              >
                Cancel
              </button>
            )}

            {reviewing ? (
              <button
                type="button"
                className="contract-service-submit-btn"
                onClick={confirmRegistration}
                disabled={submitting}
              >
                {submitting ? "Saving…" : "Confirm & Save"}
              </button>
            ) : (
              <button
                type="submit"
                className="contract-service-submit-btn"
                disabled={submitting}
              >
                {submitting ? "Saving…" : "Review"}
              </button>
            )}

          </div>

        </form>
      </div>
    </div>,
    document.body
  );
}
