import { useState } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";
import Logo from '../assets/Dotr_logo.png'

// Reusable labeled input
function Field({ label, ...props }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input {...props} />
    </label>
  );
}

// Reusable labeled select
function SelectField({ label, name, value, onChange, options }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select name={name} value={value} onChange={onChange}>
        <option value="" disabled></option>
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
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
  dateOfOriginalAppointment: "",
  dateOfLastPromotion: "",
  plantillaItemNumber: "",
  positionTitle: "",
  salaryGrade: "",
  areaCode: "",
  areaType: "",
  positionLevel: "",
  ppaAttribute: "",
  operatingUnit: "",
  placeOfAssignment: "",
};

export default function AddForm({ onClose }) {
  const [formData, setFormData] = useState(initialFormData);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    console.log("Form data:", formData);
    onClose();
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

            <h4 className="form-subheading">Name</h4>
            <div className="form-row">
              <Field label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} />
              <Field label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} />
              <Field label="Middle Name" name="middleName" value={formData.middleName} onChange={handleChange} />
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
              <Field label="Date of Original Appointment" type="date" name="dateOfOriginalAppointment" value={formData.dateOfOriginalAppointment} onChange={handleChange} />
              <Field label="Date of Last Promotion" type="date" name="dateOfLastPromotion" value={formData.dateOfLastPromotion} onChange={handleChange} />
            </div>
          </section>

          <section className="form-section">
            <h3>Position Information</h3>

            <h4 className="form-subheading">Item Details</h4>
            <div className="form-row">
              <Field label="Plantilla Item Number" name="plantillaItemNumber" value={formData.plantillaItemNumber} onChange={handleChange} />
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
              <Field label="P/P/PA Attribute" name="ppaAttribute" value={formData.ppaAttribute} onChange={handleChange} />
              <Field label="Operating Unit" name="operatingUnit" value={formData.operatingUnit} onChange={handleChange} />
              <Field label="Place of Assignment" name="placeOfAssignment" value={formData.placeOfAssignment} onChange={handleChange} />
            </div>
          </section>

          <div className="form-actions">
            <button type="button" onClick={onClose} className="cancel-btn">Cancel</button>
            <button type="submit" className="submit-btn">Submit</button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}