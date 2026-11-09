import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, AlertCircle } from "lucide-react";
import DraftStatusIndicator from "./DraftStatusIndicator";
import { useDraft } from "../hooks/useDraft";
import DatePicker from "../components/DatePicker";
import Logo from "../assets/Dotr_logo.png";
import SexRadio from "../components/SexRadio";
import { formatToday } from "../utils/date";
import { cleanDisplayLabel } from "../utils/display";
import useDropdown from "../hooks/useDropdown";
import {
  validateContractField,
  validateContractForm,
  buildContractPayload,
  mapContractServerFieldErrors,
  focusContractError,
} from "../utils/contractValidation";
import { formatTinInput } from "../utils/tin";
import { showSuccess, showWarning } from "../utils/toast";
import { createEmployee } from "../api/employeeApi";
import "../styles/components/ContractServiceAddForm.css";


function PhoneField({ label, name, value, onChange, error, wrapperStyle }) {
  // Strip the "+63" prefix (if present) to get just the digits typed
  const digits = value?.startsWith("+63") ? value.slice(3) : value || "";

  const formatDisplay = (raw) => {
  // raw = digits only, e.g. "9123456789"
  const part1 = raw.slice(0, 3);
  const part2 = raw.slice(3, 6);
  const part3 = raw.slice(6, 10);
  return [part1, part2, part3].filter(Boolean).join(" ");
};

  const handleInput = (e) => {
    let typed = e.target.value.replace(/\D/g, ""); // digits only
    typed = typed.slice(0, 10); // 9XXXXXXXXX — 10 digits total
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


function ContractServiceSelect({ label, name, value, options, onChange, error }) {
  const [isOpen, setIsOpen] = useDropdown();
  const wrapperRef = useRef(null);

  // Close on outside click / Escape — this menu had no dismissal path other
  // than picking an option, so it could sit open over the rest of the form.
  useEffect(() => {
    if (!isOpen) return undefined;

    function handleOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, setIsOpen]);

  const selectedOption = options.find(
    (option) => option.value === value
  );

  const selectOption = (option) => {
    onChange({
      target: {
        name,
        value: option.value,
      },
    });

    setIsOpen(false);
  };

  return (
    <div
      ref={wrapperRef}
      className={`contract-service-field contract-service-combo-field${
      error ? " field-invalid" : ""
    }`}>
      <button
        type="button"
        name={name}
        className={`contract-service-select-trigger${
          value ? " contract-service-select-filled" : ""
        }`}
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        {value ? cleanDisplayLabel(selectedOption?.label) : ""}
      </button>

      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}

      <span
        className={`contract-service-field-label${
          isOpen || value
            ? " contract-service-field-label-floating"
            : ""
        }`}
      >
        {label}
      </span>

      {isOpen && (
        <ul
          className="contract-service-combo-dropdown"
          role="listbox"
        >
          {options.map((option) => (
            <li
              key={option.value}
              className={`contract-service-combo-option${
                option.value === value ? " highlighted" : ""
              }`}
              onClick={() => selectOption(option)}
              role="option"
              aria-selected={option.value === value}
            >
              {cleanDisplayLabel(option.label)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Every COS field the draft must preserve. Kept outside the component so a
// discard can restore the same blank shape the form started with.
const initialContractFormData = {
  first_name: "",
  middle_name: "",
  last_name: "",

  sex: "",
  civil_status: "",
  citizenship: "Filipino",
  date_of_birth: "",

  tin_id: "",

  email: "",
  contact_number: "",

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

  // Draft tracking identity: the signed-in account (set at login, cleared on
  // logout). One user never sees another user's COS draft, and the form key
  // keeps COS drafts separate from Employee Add drafts.
  const [draftUserEmail] = useState(() => localStorage.getItem("hris_actor_email") || "");

  const draft = useDraft({
    userEmail: draftUserEmail,
    formKey: "contract-add",
    loadDraftData: () => formDataRef.current,
    applyDraftData: (data) => {
      formDataRef.current = { ...initialContractFormData, ...data };
      setFormData(formDataRef.current);
    },
    clearData: () => {
      formDataRef.current = initialContractFormData;
      setFormData(initialContractFormData);
    },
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
    const { name, value } = event.target;

    const next = { ...formDataRef.current, [name]: value };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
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
    const next = { ...formDataRef.current, [name]: value };
    formDataRef.current = next;
    setFormData(next);
    draft.scheduleSave();
    runLiveValidation(name, next);
  };

  // ============================================================
  // SUBMIT — posts to POST /employees with employmentType
  // "Contract". The backend stores the personnel row, contact
  // info, contract dates, and the Job Order / Contract of
  // Service type. Field errors from the server are shown in
  // the form's error banner; onSubmit() is called after a
  // successful create so the page can reload its list.
  // ============================================================
  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");

    // 1) Client-side validation — mirrors the backend rules so most
    // mistakes are caught before the request is ever sent.
    const { fields, isValid } = validateContractForm(formData);

    if (!isValid) {
      setAttempted(true);
      setFieldErrors(fields);
      setError("Please fix the highlighted fields below.");
      focusContractError(Object.keys(fields));
      return;
    }

    setError("");
    setFieldErrors({});
    setSubmitting(true);

    // 2) Build the canonical employee payload (same shape Addform uses,
    // with the contract-specific date/status fields).
    const payload = buildContractPayload(formData);

    try {
      await createEmployee({
        firstName: payload.first_name,
        middleName: payload.middle_name || undefined,
        lastName: payload.last_name,
        sex: payload.sex,
        dateOfBirth: payload.date_of_birth,
        civilStatus: payload.civil_status,
        citizenship: payload.citizenship || undefined,
        tinNumber: payload.tin_id,
        emailAddress: payload.email || undefined,
        mobileNumber: payload.contact_number || undefined,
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
    <div className="contract-service-overlay force-light-theme">
      <div className="contract-service-modal">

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

          <h2 className="contract-service-form-title">
            Add Form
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

  {/* CIVIL STATUS */}              <ContractServiceSelect
                label="Civil Status"
                name="civil_status"
                value={formData.civil_status}
                onChange={handleChange}
                error={fieldErrors.civil_status}
                options={[
      {
        value: "",
        label: "Select Civil Status",
      },
      {
        value: "Single",
        label: "Single",
      },
      {
        value: "Married",
        label: "Married",
      },
      {
        value: "Widowed",
        label: "Widowed",
      },
      {
        value: "Separated",
        label: "Separated",
      },
      {
        value: "Divorced",
        label: "Divorced",
      },
    ]}
  />

  {/* CITIZENSHIP */}              <ContractServiceSelect
                label="Citizenship"
                name="citizenship"
                value={formData.citizenship}
                onChange={handleChange}
                error={fieldErrors.citizenship}
                options={[
      {
        value: "",
        label: "Select Citizenship",
      },
      {
        value: "Filipino",
        label: "Filipino",
      },
      {
        value: "Dual Citizenship",
        label: "Dual Citizenship",
      },
      {
        value: "Foreign National",
        label: "Foreign National",
      },
    ]}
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
                />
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

              <ContractServiceSelect
                label="Employment Status"
                name="employment_status_name"
                value={formData.employment_status_name}
                onChange={handleChange}
                error={fieldErrors.employment_status_name}
                options={[
                  {
                    value: "",
                    label: "Select Employment Status",
                  },
                  {
                    value: "Job Order",
                    label: "Job Order",
                  },
                  {
                    value: "Contract of Service",
                    label: "Contract of Service",
                  },
                ]}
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

            <button
              type="button"
              onClick={onClose}
              className="contract-service-cancel-btn"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="contract-service-submit-btn"
              disabled={submitting}
            >
              {submitting ? "Saving…" : "Submit"}
            </button>

          </div>

        </form>
      </div>
    </div>,
    document.body
  );
}
