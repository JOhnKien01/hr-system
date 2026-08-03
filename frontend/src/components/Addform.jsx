import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import Logo from '../assets/Dotr_logo.png'
import { createEmployee, getDropdownOptions } from "../api/employeeApi";

function Field({ label, ...props }) {
  return (
    <label className="field">
      <input {...props} placeholder=" " />
      <span className="field-label">{label}</span>
    </label>
  );
}

function SelectField({ label, name, value, onChange, options }) {
  return (
    <label className="field">
      <select name={name} value={value} onChange={onChange}>
        <option value="" disabled></option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      <span className="field-label">{label}</span>
    </label>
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

  useEffect(() => {
    getDropdownOptions()
      .then(setDropdowns)
      .catch((err) => setError("Failed to load form options: " + err.message));
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const savedEmployee = await createEmployee(formData);
      if (onEmployeeAdded) onEmployeeAdded(savedEmployee);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const today = new Date().toLocaleDateString();

  if (!dropdowns) {
    return createPortal(
      <div className="overlay"><div className="modal"><p style={{ padding: 24 }}>Loading form…</p></div></div>,
      document.body
    );
  }

  return createPortal(
    <div className="overlay">
      <div className="modal">
        <div className="modal-header">
          <div className="form-header">
            <div className="logo-placeholder">
              <img src={Logo} alt="Department of Transportation Logo" />
            </div>
            <span className="date-today">Date: {today}</span>
          </div>
          <h2 className="form-title">Employee Assignment Form</h2>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <section className="form-section">
            <h3>Personal Information</h3>

            <h4 className="form-subheading">Full Name</h4>
            <div className="form-row">
              <Field label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} autoComplete="family-name" />
              <Field label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} autoComplete="given-name" />
              <Field label="Middle Name" name="middleName" value={formData.middleName} onChange={handleChange} autoComplete="off" />
            </div>

            <h4 className="form-subheading">Identity</h4>
            <div className="form-row">
              <SelectField label="Sex" name="sex" value={formData.sex} onChange={handleChange}
                options={[{ value: "Male", label: "Male" }, { value: "Female", label: "Female" }]} />
              <Field label="Date of Birth" type="date" name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} />
              <Field label="TIN" name="tin" value={formData.tin} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Qualifications & History</h4>
            <div className="form-row">
              <Field label="Eligibility" name="eligibility" value={formData.eligibility} onChange={handleChange} />
              <Field label="Date of Original Appointment" type="date" name="dateOriginalAppointment" value={formData.dateOriginalAppointment} onChange={handleChange} />
              <Field label="Date of Last Promotion" type="date" name="dateOfLastPromotion" value={formData.dateOfLastPromotion} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Status</h4>
            <div className="form-row">
              <SelectField
                label="Employment Status"
                name="status"
                value={formData.status}
                onChange={handleChange}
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
              <SelectField
                label="Position"
                name="positionId"
                value={formData.positionId}
                onChange={handleChange}
                options={dropdowns.positions.map((p) => ({
                  value: p.position_id,
                  label: `${p.position_code} — ${p.position_title}`,
                }))}
              />
            </div>
            <div className="form-row">
              <Field label="Item Sequence" name="itemSequence" value={formData.itemSequence} onChange={handleChange} placeholder="e.g. 99" />
              <Field label="Item Year" name="itemYear" value={formData.itemYear} onChange={handleChange} placeholder="e.g. 2017" />
              <Field label="Step" name="step" value={formData.step} onChange={handleChange} />
            </div>
            <div className="form-row">
              <Field label="Salary Grade" name="salaryGrade" value={formData.salaryGrade} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Area Assignment</h4>
            <div className="form-row">
              <SelectField
                label="Area Code"
                name="areaCode"
                value={formData.areaCode}
                onChange={handleChange}
                options={dropdowns.areaCodes.map((a) => ({ value: a.area_code, label: a.area_name }))}
              />
              <SelectField
                label="Area Type"
                name="areaType"
                value={formData.areaType}
                onChange={handleChange}
                options={dropdowns.areaTypes.map((a) => ({ value: a.area_type_code, label: a.area_type_name }))}
              />
              <SelectField
                label="Position Level"
                name="positionLevel"
                value={formData.positionLevel}
                onChange={handleChange}
                options={dropdowns.positionLevels.map((p) => ({ value: p.position_level_code, label: p.position_level_name }))}
              />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <Field label="P/P/A Attribute" name="ppaAttribution" value={formData.ppaAttribution} onChange={handleChange} />
              <SelectField
                label="Operating Unit"
                name="operatingUnit"
                value={formData.operatingUnit}
                onChange={handleChange}
                options={dropdowns.operatingUnits.map((o) => ({ value: o.operating_unit_id, label: o.operating_unit_name }))}
              />
              <SelectField
                label="Place of Assignment"
                name="placeOfAssignment"
                value={formData.placeOfAssignment}
                onChange={handleChange}
                options={dropdowns.placesOfAssignment.map((p) => ({ value: p.place_id, label: p.place_name }))}
              />
            </div>
          </section>

          {error && <div className="form-error">{error}</div>}

          <div className="form-actions">
            <button type="button" onClick={onClose} className="cancel-btn" disabled={isSubmitting}>Cancel</button>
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