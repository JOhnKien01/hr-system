import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import Logo from "../assets/Dotr_logo.png";
import { X, AlertCircle } from "lucide-react";
import { createEmployee, getDropdownOptions } from "../api/employeeApi";

// Reusable labeled input — accepts an optional `error` message and `wrapperStyle`
// to control this field's width/flex within a form-row
function Field({ label, error, wrapperStyle, ...props }) {
  return (
    <label
      className={`field${error ? " field-invalid" : ""}`}
      style={wrapperStyle}
    >
      <input {...props} placeholder=" " />
      <span className="field-label">{label}</span>
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}
    </label>
  );
}

// PH-specific phone field: shows a fixed "+63" prefix and only accepts the
// 10-digit subscriber number after it (starts with 9, e.g. 9171234567).
// Internally stores/reports the full value as "+639XXXXXXXXX" via
// onChange(name, fullValue) so it drops straight into formData.
function PhoneField({ label, name, value, onChange, error, wrapperStyle }) {
  const digits = value?.startsWith("+63") ? value.slice(3) : value || "";

  const handleInput = (e) => {
    let typed = e.target.value.replace(/\D/g, "");
    typed = typed.slice(0, 10);
    onChange(name, typed ? `+63${typed}` : "");
  };

  return (
    <label
      className={`field phone-field${error ? " field-invalid" : ""}`}
      style={wrapperStyle}
    >
      <div className="phone-input-group">
        <span className="phone-prefix">+63</span>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={digits}
          onChange={handleInput}
          placeholder=""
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

// Searchable combo field — click-only by default (typing disabled), resolves
// back to the real underlying value/ID. Reused across every combo dropdown
// EXCEPT Plantilla Item, which uses its own PlantillaComboField below.
function ComboField({
  label,
  name,
  options,
  value,
  onSelect,
  error,
  wrapperStyle,
  readOnly = true,
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? found.label : "";
  });
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    const found = options.find((o) => String(o.value) === String(value));
    setQuery(found ? found.label : "");
  }

  const filteredOptions = options.filter((o) =>
    o.label.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectOption = (opt) => {
    setQuery(opt.label);
    onSelect(name, opt.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setQuery("");
    onSelect(name, "");
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (o) => o.label.toLowerCase() === typed.toLowerCase(),
    );
    onSelect(name, match ? match.value : "");
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        Math.min(prev + 1, filteredOptions.length - 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div
      className={`field combo-field${error ? " field-invalid" : ""}`}
      style={wrapperStyle}
      ref={wrapperRef}
    >
      <input
        name={name}
        value={query}
        onChange={readOnly ? undefined : handleInputChange}
        onFocus={() => setIsOpen(true)}
        onKeyDown={readOnly ? undefined : handleKeyDown}
        autoComplete="off"
        placeholder=" "
        readOnly={readOnly}
      />
      <span className="field-label">{label}</span>
      {query && (
        <button
          type="button"
          className="combo-clear-btn"
          onClick={handleClear}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={`Clear ${label}`}
          tabIndex={-1}
        >
          <X size={14} />
        </button>
      )}
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}

      {isOpen && filteredOptions.length > 0 && (
        <ul className="combo-dropdown">
          {filteredOptions.map((opt, index) => (
            <li
              key={opt.value}
              className={
                "combo-option" +
                (index === highlightedIndex ? " highlighted" : "")
              }
              onMouseDown={() => selectOption(opt)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}

      {isOpen && filteredOptions.length === 0 && (
        <ul className="combo-dropdown">
          <li className="combo-option combo-empty">No matches found</li>
        </ul>
      )}
    </div>
  );
}

// Dedicated searchable combo field for Plantilla Item ONLY — always
// typeable (type-to-filter).
function PlantillaComboField({
  label,
  name,
  options,
  value,
  onSelect,
  error,
  wrapperStyle,
}) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? found.label : "";
  });
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    const found = options.find((o) => String(o.value) === String(value));
    setQuery(found ? found.label : "");
  }

  const filteredOptions = options.filter((o) =>
    o.label.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectOption = (opt) => {
    setQuery(opt.label);
    onSelect(name, opt.value);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setQuery("");
    onSelect(name, "");
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (o) => o.label.toLowerCase() === typed.toLowerCase(),
    );
    onSelect(name, match ? match.value : "");
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        Math.min(prev + 1, filteredOptions.length - 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div
      className={`field combo-field${error ? " field-invalid" : ""}`}
      style={wrapperStyle}
      ref={wrapperRef}
    >
      <input
        name={name}
        value={query}
        onChange={handleInputChange}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        placeholder=" "
      />
      <span className="field-label">{label}</span>
      {query && (
        <button
          type="button"
          className="combo-clear-btn"
          onClick={handleClear}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={`Clear ${label}`}
          tabIndex={-1}
        >
          <X size={14} />
        </button>
      )}
      {error && (
        <span className="field-error-icon" tabIndex={0}>
          <AlertCircle size={16} />
          <span className="field-error-tooltip">{error}</span>
        </span>
      )}

      {isOpen && filteredOptions.length > 0 && (
        <ul className="combo-dropdown">
          {filteredOptions.map((opt, index) => (
            <li
              key={opt.value}
              className={
                "combo-option" +
                (index === highlightedIndex ? " highlighted" : "")
              }
              onMouseDown={() => selectOption(opt)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}

      {isOpen && filteredOptions.length === 0 && (
        <ul className="combo-dropdown">
          <li className="combo-option combo-empty">No matches found</li>
        </ul>
      )}
    </div>
  );
}

// This form only creates Official employees for now — Contract employees
// (dateHired, no plantilla item) will get their own, simpler form later.
// Fixed, not user-editable — always sent as-is to createEmployee().
const EMPLOYMENT_TYPE = "Official";

const initialFormData = {
  lastName: "",
  firstName: "",
  middleName: "",
  sex: "",
  civilStatus: "",
  citizenship: "",
  dateOfBirth: "",
  tinNumber: "", // was "tin" — backend reads req.body.tinNumber
  eligibility: "",
  dateOriginalAppointment: "",
  dateOfLastPromotion: "",
  employmentStatusId: "", // was "status" — backend reads req.body.employmentStatusId

  // Contact information
  emailAddress: "",
  mobileNumber: "",
  residentialAddress: "",

  // Selecting this drives everything below it
  plantillaId: "",

  // Auto-filled from the selected plantilla item (display-only — not sent
  // to createEmployee individually; the backend looks these up itself from
  // plantillaId, they're just here so the read-only fields have something
  // to show without re-deriving `selectedItem` everywhere)
  positionId: "",
  itemSequence: "",
  itemYear: "",
  area_code: "",
  salaryGrade: "",
  areaType: "",
  positionLevel: "",

  // User-entered — the item's pre-loaded step is just a starting default
  step: "1",

  // NEW — backend's service_record insert needs both of these and neither
  // had an input before now
  designation: "",
  salary: "",

  // Entered manually
  ppaAttribution: "",
  operatingUnit: "",
  placeOfAssignmentId: "", // was "placeOfAssignment" — backend reads req.body.placeOfAssignmentId
};

export default function AddForm({ onClose, onEmployeeAdded }) {
  const [formData, setFormData] = useState(initialFormData);
  const [dropdowns, setDropdowns] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let cancelled = false;

    async function loadDropdowns() {
      try {
        const options = await getDropdownOptions();
        if (!cancelled) {
          setDropdowns(options);
        }
      } catch (err) {
        if (!cancelled) {
          setError("Failed to load form options: " + err.message);
        }
      }
    }

    loadDropdowns();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleComboSelect = (name, val) => {
    setFormData((prev) => ({ ...prev, [name]: val }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  // Selecting a Plantilla Item auto-fills position, item sequence/year,
  // salary grade, area type, position level, and the default
  // operating unit / place of assignment — pulled straight from that
  // item's row in the DB. Step is intentionally left blank for the
  // user to enter fresh.
  const handlePlantillaSelect = (name, value) => {
    const item = dropdowns?.vacantPlantillaItems?.find(
      (v) => String(v.plantilla_id) === String(value),
    );

    setFormData((prev) => ({
      ...prev,
      plantillaId: value,
      positionId: item?.position_id ?? "",
      itemSequence: item?.item_number ?? "",
      itemYear: item?.plantilla_year ?? "",
      area_code: item?.area_code ?? "",
      salaryGrade: item?.salary_grade_value ?? "",
      areaType: item?.area_type_code ?? "",
      positionLevel: item?.position_level_code ?? "",
      step: "1",
    }));

    if (fieldErrors.plantillaId) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.plantillaId;
        return next;
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const savedEmployee = await createEmployee({
        ...formData,
        employmentType: EMPLOYMENT_TYPE,
      });
      if (onEmployeeAdded) onEmployeeAdded(savedEmployee);
      onClose();
    } catch (err) {
      if (err.fields) {
        setFieldErrors(err.fields);
        setError("Please fix the highlighted fields below.");
      } else {
        setError(err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const today = new Date().toLocaleDateString();
  const currentTime = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (!dropdowns) {
    return createPortal(
      <div className="overlay">
        <div className="modal">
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
          <p style={{ padding: 24 }}>{error ? error : "Loading form…"}</p>
        </div>
      </div>,
      document.body,
    );
  }

  const selectedItem = dropdowns.vacantPlantillaItems?.find(
    (v) => String(v.plantilla_id) === String(formData.plantillaId),
  );

  return createPortal(
    <div className="overlay">
      <div className="modal">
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
          <h2 className="form-title">Employee Assignment Form</h2>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <section className="form-section">
            <h3>Personal Information</h3>

            <h4 className="form-subheading">Full Name</h4>
            <div className="form-row">
              <Field
                label="Last Name"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                autoComplete="family-name"
                error={fieldErrors.lastName}
              />
              <Field
                label="First Name"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                autoComplete="given-name"
                error={fieldErrors.firstName}
              />
              <Field
                label="Middle Name"
                name="middleName"
                value={formData.middleName}
                onChange={handleChange}
                autoComplete="off"
                error={fieldErrors.middleName}
              />
            </div>

            <h4 className="form-subheading">Identity</h4>
            <div className="form-row">
              <ComboField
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
                options={[
                  { value: "Single", label: "Single" },
                  { value: "Married", label: "Married" },
                  { value: "Widowed", label: "Widowed" },
                  { value: "Separated", label: "Separated" },
                  { value: "Divorced", label: "Divorced" },
                ]}
              />
              <ComboField
                label="Citizenship"
                name="citizenship"
                value={formData.citizenship}
                onSelect={handleComboSelect}
                error={fieldErrors.citizenship}
                options={[
                  { value: "Filipino", label: "Filipino" },
                  { value: "Dual Citizen", label: "Dual Citizen" },
                  { value: "Foreign National", label: "Foreign National" },
                ]}
              />
            </div>
            <div className="form-row">
              <Field
                label="Date of Birth"
                type="date"
                name="dateOfBirth"
                value={formData.dateOfBirth}
                onChange={handleChange}
                error={fieldErrors.dateOfBirth}
              />
              <Field
                label="TIN"
                name="tinNumber"
                value={formData.tinNumber}
                onChange={handleChange}
                error={fieldErrors.tinNumber}
              />
            </div>

            <h4 className="form-subheading">Contact Information</h4>
            <div className="form-row">
              <Field
                label="Email Address"
                type="email"
                name="emailAddress"
                value={formData.emailAddress}
                onChange={handleChange}
                autoComplete="email"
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
                label="Residential Address"
                name="residentialAddress"
                value={formData.residentialAddress}
                onChange={handleChange}
                autoComplete="street-address"
                error={fieldErrors.residentialAddress}
              />
            </div>

            <h4 className="form-subheading">Qualifications & History</h4>
            <div className="form-row">
              <Field
                label="Eligibility"
                name="eligibility"
                value={formData.eligibility}
                onChange={handleChange}
                error={fieldErrors.eligibility}
              />
            </div>
            <div className="form-row">
              <Field
                label="Date of Original Appointment"
                type="date"
                name="dateOriginalAppointment"
                value={formData.dateOriginalAppointment}
                onChange={handleChange}
                error={fieldErrors.dateOriginalAppointment}
              />
              <Field
                label="Date of Last Promotion"
                type="date"
                name="dateOfLastPromotion"
                value={formData.dateOfLastPromotion}
                onChange={handleChange}
                error={fieldErrors.dateOfLastPromotion}
              />
            </div>

            <h4 className="form-subheading">Status</h4>
            <div className="form-row">
              <ComboField
                label="Employment Status"
                name="employmentStatusId"
                value={formData.employmentStatusId}
                onSelect={handleComboSelect}
                error={fieldErrors.employmentStatusId}
                wrapperStyle={{ flex: "0 1 260px" }}
                options={dropdowns.employmentStatuses.map((s) => ({
                  value: s.employment_status_id,
                  label: s.employment_status_name,
                }))}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Position Information</h3>

            <h4 className="form-subheading">Plantilla Item</h4>
            <div className="form-row">
              <PlantillaComboField
                label="Plantilla Item No."
                name="plantillaId"
                value={formData.plantillaId}
                onSelect={handlePlantillaSelect}
                error={fieldErrors.plantillaId}
                options={(dropdowns.vacantPlantillaItems || []).map((v) => ({
                  value: v.plantilla_id,
                  label: `${v.office_code}-${v.position_code}-${v.item_number}-${v.plantilla_year}`,
                }))}
              />
            </div>

            <div className="form-row">
              <Field
                label="Position Title"
                name="positionTitle"
                value={selectedItem ? ` ${selectedItem.position_title}` : ""}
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
                onChange={handleChange}
                error={fieldErrors.step}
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
                value={selectedItem?.area_type_name ?? ""}
                readOnly
                disabled
              />
            </div>
            <div className="form-row">
              <Field
                label="Position Level"
                name="positionLevelDisplay"
                value={selectedItem ? selectedItem.position_level_name : ""}
                readOnly
                disabled
              />
            </div>

            <h4 className="form-subheading">Assignment Details</h4>
            <div className="form-row">
              <Field
                label="Designation"
                name="designation"
                value={formData.designation}
                onChange={handleChange}
                error={fieldErrors.designation}
              />
              <Field
                label="Salary"
                type="number"
                name="salary"
                value={formData.salary}
                onChange={handleChange}
                error={fieldErrors.salary}
              />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <ComboField
                label="P/P/A Attribute"
                name="ppaAttribution"
                value={formData.ppaAttribution}
                onSelect={handleComboSelect}
                error={fieldErrors.ppaAttribution}
                options={[
                  { value: "100000100001000", label: "100000100001000" },
                  { value: "330100100001000", label: "330100100001000" },
                ]}
              />
              <ComboField
                label="Operating Unit"
                name="operatingUnit"
                value={formData.operatingUnit}
                onSelect={handleComboSelect}
                error={fieldErrors.operatingUnit}
                options={dropdowns.operatingUnits.map((o) => ({
                  value: o.operating_unit_id,
                  label: o.operating_unit_name,
                }))}
              />
              <ComboField
                label="Place of Assignment"
                name="placeOfAssignmentId"
                value={formData.placeOfAssignmentId}
                onSelect={handleComboSelect}
                error={fieldErrors.placeOfAssignmentId}
                options={dropdowns.placesOfAssignment.map((p) => ({
                  value: p.place_id,
                  label: p.place_name,
                }))}
              />
            </div>
          </section>

          {error && (
            <div className="form-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              onClick={onClose}
              className="cancel-btn"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="submit-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Saving…" : "Submit"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}