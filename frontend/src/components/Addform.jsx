import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import Logo from '../assets/Dotr_logo.png'
import { X, AlertCircle } from "lucide-react";
import { createEmployee, getDropdownOptions } from "../api/employeeApi";

// Reusable labeled input — accepts an optional `error` message
function Field({ label, error, ...props }) {
  return (
    <label className={`field${error ? " field-invalid" : ""}`}>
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

// Searchable combo field — type to filter, resolves back to the real underlying value/ID
// options: array of { value, label }
// Uses a fully custom dropdown list (not native <datalist>) so it can be styled to match the app
// Also accepts an optional `error` message
function ComboField({ label, name, options, value, onSelect, error }) {
  const [query, setQuery] = useState(() => {
    const found = options.find((o) => String(o.value) === String(value));
    return found ? found.label : "";
  });
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  const filteredOptions = options.filter((o) =>
    o.label.toLowerCase().includes(query.toLowerCase())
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

  const handleInputChange = (e) => {
    const typed = e.target.value;
    setQuery(typed);
    setIsOpen(true);
    setHighlightedIndex(-1);

    const match = options.find(
      (o) => o.label.toLowerCase() === typed.toLowerCase()
    );
    onSelect(name, match ? match.value : "");
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.min(prev + 1, filteredOptions.length - 1));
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
    <div className={`field combo-field${error ? " field-invalid" : ""}`} ref={wrapperRef}>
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
                "combo-option" + (index === highlightedIndex ? " highlighted" : "")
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

const initialFormData = {
  lastName: "",
  firstName: "",
  middleName: "",
  sex: "",
  dateOfBirth: "",
  tin: "",
  eligibility: "",
  dateOriginalAppointment: "",
  dateOfLastPromotion: "",
  status: "",
  positionId: "",
  itemSequence: "",
  itemYear: "",
  step: "",
  salaryGrade: "",
  areaCode: "",
  areaType: "",
  positionLevel: "",
  ppaAttribution: "",
  operatingUnit: "",
  placeOfAssignment: "",
};

export default function AddForm({ onClose, onEmployeeAdded }) {
  const [formData, setFormData] = useState(initialFormData);
  const [dropdowns, setDropdowns] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    getDropdownOptions()
      .then(setDropdowns)
      .catch((err) => setError("Failed to load form options: " + err.message));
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const savedEmployee = await createEmployee(formData);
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
  const currentTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  if (!dropdowns) {
    return createPortal(
      <div className="overlay">
        <div className="modal">
          <div className="modal-header">
            <div className="form-header">
              <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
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
          <p style={{ padding: 24 }}>
            {error ? error : "Loading form…"}
          </p>
        </div>
      </div>,
      document.body
    );
  }

  const selectedPosition = dropdowns.positions.find(
    (p) => String(p.position_id) === String(formData.positionId)
  );
  const previewCode = selectedPosition ? selectedPosition.position_code : "…";

  return createPortal(
    <div className="overlay">
      <div className="modal">
        <div className="modal-header">
          <div className="form-header">
            <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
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
              <Field label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} autoComplete="family-name" error={fieldErrors.lastName} />
              <Field label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} autoComplete="given-name" error={fieldErrors.firstName} />
              <Field label="Middle Name" name="middleName" value={formData.middleName} onChange={handleChange} autoComplete="off" error={fieldErrors.middleName} />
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
              <Field label="Date of Birth" type="date" name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} error={fieldErrors.dateOfBirth} />
              <Field label="TIN" name="tin" value={formData.tin} onChange={handleChange} error={fieldErrors.tin} />
            </div>

            <h4 className="form-subheading">Qualifications & History</h4>
            <div className="form-row">
              <Field label="Eligibility" name="eligibility" value={formData.eligibility} onChange={handleChange} error={fieldErrors.eligibility} />
              <Field label="Date of Original Appointment" type="date" name="dateOriginalAppointment" value={formData.dateOriginalAppointment} onChange={handleChange} error={fieldErrors.dateOriginalAppointment} />
              <Field label="Date of Last Promotion" type="date" name="dateOfLastPromotion" value={formData.dateOfLastPromotion} onChange={handleChange} error={fieldErrors.dateOfLastPromotion} />
            </div>

            <h4 className="form-subheading">Status</h4>
            <div className="form-row">
              <ComboField
                label="Employment Status"
                name="status"
                value={formData.status}
                onSelect={handleComboSelect}
                error={fieldErrors.status}
                options={dropdowns.employmentStatuses.map((s) => ({
                  value: s.employment_status_code,
                  label: s.employment_status_name,
                }))}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Position Information</h3>

            <h4 className="form-subheading">Plantilla Item</h4>
            <div className="form-row">
              <div className="field field-preview">
                <span className="field-label">Plantilla Item No. (preview)</span>
                <span className="preview-value">
                  OSEC-DOTrB-{previewCode}-{formData.itemSequence || "…"}-{formData.itemYear || "…"}
                </span>
              </div>
            </div>
            <div className="form-row">
              <ComboField
                label="Position"
                name="positionId"
                value={formData.positionId}
                onSelect={handleComboSelect}
                error={fieldErrors.positionId}
                options={dropdowns.positions.map((p) => ({
                  value: p.position_id,
                  label: `${p.position_code} — ${p.position_title}`,
                }))}
              />
            </div>
            <div className="form-row">
              <Field label="Item Sequence" name="itemSequence" value={formData.itemSequence} onChange={handleChange} placeholder="e.g. 99" error={fieldErrors.itemSequence} />
              <Field label="Item Year" name="itemYear" value={formData.itemYear} onChange={handleChange} placeholder="e.g. 2017" error={fieldErrors.itemYear} />
              <Field label="Step" name="step" value={formData.step} onChange={handleChange} error={fieldErrors.step} />
            </div>
            <div className="form-row">
              <Field label="Salary Grade" name="salaryGrade" value={formData.salaryGrade} onChange={handleChange} error={fieldErrors.salaryGrade} />
            </div>

            <h4 className="form-subheading">Area Assignment</h4>
            <div className="form-row">
              <ComboField
                label="Area Name"
                name="areaCode"
                value={formData.areaCode}
                onSelect={handleComboSelect}
                error={fieldErrors.areaCode}
                options={dropdowns.areaCodes.map((a) => ({
                  value: a.area_code,
                  label: a.area_name,
                }))}
              />
              <ComboField
                label="Area Type"
                name="areaType"
                value={formData.areaType}
                onSelect={handleComboSelect}
                error={fieldErrors.areaType}
                options={dropdowns.areaTypes.map((a) => ({
                  value: a.area_type_code,
                  label: a.area_type_name,
                }))}
              />
              <ComboField
                label="Position Level"
                name="positionLevel"
                value={formData.positionLevel}
                onSelect={handleComboSelect}
                error={fieldErrors.positionLevel}
                options={dropdowns.positionLevels.map((p) => ({
                  value: p.position_level_code,
                  label: p.position_level_name,
                }))}
              />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <Field label="P/P/A Attribute" name="ppaAttribution" value={formData.ppaAttribution} onChange={handleChange} error={fieldErrors.ppaAttribution} />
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
                name="placeOfAssignment"
                value={formData.placeOfAssignment}
                onSelect={handleComboSelect}
                error={fieldErrors.placeOfAssignment}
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
            <button type="button" onClick={onClose} className="cancel-btn" disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="submit-btn" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Submit"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}