import { useState } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import Logo from '../assets/Dotr_logo.png'
import { createEmployee } from "../api/employeeApi";

// Reusable labeled input
function Field({ label, ...props }) {
  return (
    <label className="field">
      <input {...props} placeholder=" " />
      <span className="field-label">{label}</span>
    </label>
  );
}

// Reusable labeled select
function SelectField({ label, name, value, onChange, options }) {
  return (
    <label className="field">
      <select name={name} value={value} onChange={onChange}>
        <option value="" disabled></option>
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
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
  plantillaItemId: "",
  positionCode: "",
  itemSequence: "",
  itemYear: "",
  step: "",
  positionTitle: "",
  salaryGrade: "",
  areaCode: "",
  areaType: "",
  positionLevel: "",
  ppaAttribution: "",
  operatingUnit: "",
  placeOfAssignment: "",
  effectiveDate: "",
};

export default function AddForm({ onClose, onEmployeeAdded }) {
  const [formData, setFormData] = useState(initialFormData);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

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
              <SelectField label="Sex" name="sex" value={formData.sex} onChange={handleChange} options={["Male", "Female"]} />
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
                options={["Permanent", "Temporary", "Casual", "Contractual", "Coterminous"]}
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
                  OSEC-DOTrB-{formData.positionCode || "…"}-{formData.itemSequence || "…"}-{formData.itemYear || "…"}
                </span>
              </div>
            </div>
            <div className="form-row">
              <Field label="Position Code" name="positionCode" value={formData.positionCode} onChange={handleChange} placeholder="e.g. ARPOI" />
              <Field label="Item Sequence" name="itemSequence" value={formData.itemSequence} onChange={handleChange} placeholder="e.g. 99" />
              <Field label="Item Year" name="itemYear" value={formData.itemYear} onChange={handleChange} placeholder="e.g. 2017" />
            </div>
            <div className="form-row">
              <Field label="Step" name="step" value={formData.step} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Item Details</h4>
            <div className="form-row">
              <Field label="Position Title" name="positionTitle" value={formData.positionTitle} onChange={handleChange} />
              <Field label="Salary Grade" name="salaryGrade" value={formData.salaryGrade} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Area Assignment</h4>
            <div className="form-row">
              <Field label="Area Code" name="areaCode" value={formData.areaCode} onChange={handleChange} />
              <Field label="Area Type" name="areaType" value={formData.areaType} onChange={handleChange} />
              <Field label="Position Level" name="positionLevel" value={formData.positionLevel} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Unit Assignment</h4>
            <div className="form-row">
              <Field label="P/P/A Attribute" name="ppaAttribution" value={formData.ppaAttribution} onChange={handleChange} />
              <Field label="Operating Unit" name="operatingUnit" value={formData.operatingUnit} onChange={handleChange} />
              <Field label="Place of Assignment" name="placeOfAssignment" value={formData.placeOfAssignment} onChange={handleChange} />
            </div>

            <h4 className="form-subheading">Assignment Dates</h4>
            <div className="form-row">
              <Field label="Effective Date" type="date" name="effectiveDate" value={formData.effectiveDate} onChange={handleChange} />
            </div>
          </section>

          {error && <div className="form-error">{error}</div>}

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