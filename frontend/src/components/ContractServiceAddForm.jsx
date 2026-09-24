import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, AlertCircle } from "lucide-react";
import DatePicker from "../components/DatePicker";
import Logo from "../assets/Dotr_logo.png";
import SexRadio from "../components/SexRadio";
import { formatToday } from "../utils/date";
import { cleanDisplayLabel } from "../utils/display";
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
          autoComplete="tel-national"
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


function ContractServiceSelect({ label, name, value, options, onChange }) {
  const [isOpen, setIsOpen] = useState(false);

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
    <div className="contract-service-field contract-service-combo-field">
      <button
        type="button"
        className={`contract-service-select-trigger${
          value ? " contract-service-select-filled" : ""
        }`}
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        {value ? cleanDisplayLabel(selectedOption?.label) : ""}
      </button>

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

export default function ContractServiceAddForm({
  onClose,
  onSubmit,
}) {
  const [formData, setFormData] = useState({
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

    contract_no: "",
    contract_start: "",
    contract_end: "",

    employment_status_name: "",
  });

  const [error, setError] = useState("");

  // ============================================================
  // NORMAL INPUT CHANGE
  // ============================================================
  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };


  // ============================================================
  // CUSTOM COMPONENT CHANGE
  // Used by SexRadio
  // ============================================================
  const handleComboSelect = (name, value) => {
    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ============================================================
  // SUBMIT
  // ============================================================
  const handleSubmit = (event) => {
    event.preventDefault();

    setError("");

    if (
      !formData.first_name.trim() ||
      !formData.last_name.trim() ||
      !formData.sex ||
      !formData.civil_status ||
      !formData.date_of_birth ||
      !formData.tin_id.trim() ||
      !formData.contract_no.trim() ||
      !formData.contract_start ||
      !formData.contract_end
    ) {
      setError("Please fill in all required fields.");
      return;
    }

    const fullName = [
      formData.first_name,
      formData.middle_name,
      formData.last_name,
    ]
      .filter(Boolean)
      .join(" ");

    const newContract = {
      employee_id: Date.now(),

      ...formData,

      full_name: fullName,
    };

    onSubmit(newContract);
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
    <div className="contract-service-overlay">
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
        </div>

        {/* =====================================================
            FORM
        ===================================================== */}
        <form
          onSubmit={handleSubmit}
          className="contract-service-modal-body"
        >

          {/* ===================================================
              PERSONAL INFORMATION
          =================================================== */}
          <section className="contract-service-form-section">
            <h3>Personal Information</h3>

            <h4 className="contract-service-form-subheading">
              Full Name
            </h4>

            <div className="contract-service-form-row">

              {/* FIRST NAME */}
              <div className="contract-service-field">
                <input
                  type="text"
                  name="first_name"
                  value={formData.first_name}
                  onChange={handleChange}
                  autoComplete="given-name"
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  First Name
                </span>
              </div>

              {/* MIDDLE NAME */}
              <div className="contract-service-field">
                <input
                  type="text"
                  name="middle_name"
                  value={formData.middle_name}
                  onChange={handleChange}
                  autoComplete="off"
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  Middle Name
                </span>
              </div>

              {/* LAST NAME */}
              <div className="contract-service-field">
                <input
                  type="text"
                  name="last_name"
                  value={formData.last_name}
                  onChange={handleChange}
                  autoComplete="family-name"
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  Last Name
                </span>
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
    error={null}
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

  {/* CIVIL STATUS */}
  <ContractServiceSelect
    label="Civil Status"
    name="civil_status"
    value={formData.civil_status}
    onChange={handleChange}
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

  {/* CITIZENSHIP */}
  <ContractServiceSelect
    label="Citizenship"
    name="citizenship"
    value={formData.citizenship}
    onChange={handleChange}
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
        value: "Dual Citizen",
        label: "Dual Citizen",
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

              <div className="contract-service-dob-field">
                <DatePicker
                  label="Date of Birth"
                  type="date"
                  name="date_of_birth"
                  value={formData.date_of_birth}
                  onChange={handleChange}
                  error={null}
                />
              </div>

              <div className="contract-service-field">
                <input
                  type="text"
                  name="tin_id"
                  value={formData.tin_id}
                  onChange={handleChange}
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  TIN ID
                </span>
              </div>

            </div>

            {/* =================================================
                CONTACT INFORMATION
            ================================================= */}
            <div className="contract-service-form-row">

              <div className="contract-service-field">
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  placeholder=" "
                />

                <span className="contract-service-field-label">
                  Email
                </span>
              </div>

              {/* CONTACT NUMBER */}
              <div className="contract-service-field">
                <PhoneField
                  label="Mobile Number"
                  name="contact_number"
                  value={formData.contact_number}
                  onChange={handleComboSelect}
                  error={null}
                />
              </div>

            </div>
          </section>


  
          {/* ===================================================
              CONTRACT INFORMATION
          =================================================== */}
          <section className="contract-service-form-section">
            <h3>Contract Information</h3>

            {/* EMPLOYMENT STATUS */}
            <div className="contract-service-form-row">

              <ContractServiceSelect
                label="Employment Status"
                name="employment_status_name"
                value={formData.employment_status_name}
                onChange={handleChange}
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
                error={null}
              />

              <DatePicker
                label="Contract End"
                type="date"
                name="contract_end"
                value={formData.contract_end}
                onChange={handleChange}
                error={null}
              />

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
            >
              Add Contract
            </button>

          </div>

        </form>
      </div>
    </div>,
    document.body
  );
}
