import { useState } from "react";
import { createPortal } from "react-dom";
import "../styles/components/Addform.css";

export default function AddForm({ onClose }) {
  const [formData, setFormData] = useState({
    lastName: "",
    firstName: "",
    middleName: "",
    sex: "",
    dateOfBirth: "",
    tin: "",
    eligibility: "",
    plantillaItemNumber: "",
    positionTitle: "",
    salaryGrade: "",
    areaCode: "",
    areaType: "",
    positionLevel: "",
    ppaAttribute: "",
    operatingUnit: "",
    placeOfAssignment: "",
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    console.log("Form data:", formData);
    onClose();
  };

  return createPortal(
    <div className="overlay">
      <div className="modal">
        <h2 className="form-title">Employee Assignment Form</h2>

        <form onSubmit={handleSubmit}>
          <h3>Personal Information</h3>
          <div className="form-row">
            <input name="lastName" placeholder="Last Name" value={formData.lastName} onChange={handleChange} />
            <input name="firstName" placeholder="First Name" value={formData.firstName} onChange={handleChange} />
            <input name="middleName" placeholder="Middle Name" value={formData.middleName} onChange={handleChange} />
          </div>
          <div className="form-row">
            <select name="sex" value={formData.sex} onChange={handleChange}>
              <option value="" disabled>Sex</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
                        <div className="date-wrapper">
            <input
                type="date"
                name="dateOfBirth"
                value={formData.dateOfBirth}
                onChange={handleChange}
                className={`date-input ${!formData.dateOfBirth ? "empty" : ""}`}
            />
            {!formData.dateOfBirth && (
                <span className="date-placeholder">Date of Birth</span>
            )}
            </div>
            <input name="tin" placeholder="TIN" value={formData.tin} onChange={handleChange} />
          </div>
          <div className="form-row">
            <input name="eligibility" placeholder="Eligibility" value={formData.eligibility} onChange={handleChange} />
          </div>

          <h3>Position Information</h3>
          <div className="form-row">
            <input name="plantillaItemNumber" placeholder="Plantilla Item Number" value={formData.plantillaItemNumber} onChange={handleChange} />
            <input name="positionTitle" placeholder="Position Title" value={formData.positionTitle} onChange={handleChange} />
            <input name="salaryGrade" placeholder="Salary Grade" value={formData.salaryGrade} onChange={handleChange} />
          </div>
          <div className="form-row">
            <input name="areaCode" placeholder="Area Code" value={formData.areaCode} onChange={handleChange} />
            <input name="areaType" placeholder="Area Type" value={formData.areaType} onChange={handleChange} />
            <input name="positionLevel" placeholder="Position Level" value={formData.positionLevel} onChange={handleChange} />
          </div>
          <div className="form-row">
            <input name="ppaAttribute" placeholder="P/P/PA Attribute" value={formData.ppaAttribute} onChange={handleChange} />
            <input name="operatingUnit" placeholder="Operating Unit" value={formData.operatingUnit} onChange={handleChange} />
            <input name="placeOfAssignment" placeholder="Place of Assignment" value={formData.placeOfAssignment} onChange={handleChange} />
          </div>

          <div className="form-actions">
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="submit">Submit</button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );

  
}

