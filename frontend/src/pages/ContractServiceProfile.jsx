import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft } from "lucide-react";
import { cleanDisplayLabel } from "../utils/display";

import ContractInfoRow from "../components/ContractInfoRow";
import ContractServiceProfileHeader from "../components/ContractServiceProfileHeader";
import DatePicker from "../components/DatePicker";
import NotSpecified from "../components/NotSpecified";

import "../styles/pages/ContractServiceProfile.css";

export default function ContractServiceProfile() {
  const navigate = useNavigate();
  const location = useLocation();

  /*
  =========================================================
  EDIT MODE
  =========================================================
  */

  const [isEditing, setIsEditing] = useState(false);

  /*
  =========================================================
  EMPLOYEE DATA — read from route state, fallback to defaults
  =========================================================
  */

  const incoming = location.state?.employee || {};

  const get = (source, ...keys) =>
    keys.reduce((val, key) => val || source[key] || "", "");

  const defaultEmployee = {
    firstName: get(incoming, "firstName", "first_name"),
    middleName: get(incoming, "middleName", "middle_name"),
    lastName: get(incoming, "lastName", "last_name"),
    sex: get(incoming, "sex"),
    dateOfBirth: get(incoming, "dateOfBirth", "date_of_birth"),
    civilStatus: get(incoming, "civilStatus", "civil_status"),
    tin: get(incoming, "tin", "tin_id"),
    engagementDate: get(incoming, "engagementDate", "engagement_date"),
    separationDate: get(incoming, "separationDate", "separation_date"),
    status: get(incoming, "status", "employment_status_name"),
    eligibility: "",
    reasonForSeparation: "Did Not Renew Contract",
    remark: "",
    email: get(incoming, "email"),
    phoneNumber: get(incoming, "phoneNumber", "contact_number"),
  };

  const [employee, setEmployee] = useState(defaultEmployee);

  /*
  =========================================================
  TEMPORARY EDIT DATA
  =========================================================
  */

  const [editedEmployee, setEditedEmployee] = useState(employee);

  /*
  =========================================================
  FULL NAME
  =========================================================
  */

  const fullName = [employee.firstName, employee.middleName, employee.lastName]
    .filter(Boolean)
    .join(" ");

  /*
  =========================================================
  EDIT
  =========================================================
  */

  const handleEdit = () => {
    setEditedEmployee(employee);
    setIsEditing(true);
  };

  /*
  =========================================================
  CANCEL
  =========================================================
  */

  const handleCancel = () => {
    setEditedEmployee(employee);
    setIsEditing(false);
  };

  /*
  =========================================================
  HANDLE INPUT
  =========================================================
  */

  const handleChange = (field, value) => {
    setEditedEmployee((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  /*
  =========================================================
  SAVE CHANGES
  =========================================================
  */

  const handleSave = () => {
    setEmployee(editedEmployee);
    setIsEditing(false);

    console.log("Saved Contract of Service employee:", editedEmployee);
  };

  /*
  =========================================================
  DISPLAY VALUE
  =========================================================
  */

  const displayValue = (field) => {
    const value = isEditing ? editedEmployee[field] : employee[field];

    return value || <NotSpecified />;
  };

  /*
  =========================================================
  INPUT
  =========================================================
  */

const renderInput = (field, type = "text") => {
  if (type === "date") {
    return (
      <DatePicker
        value={editedEmployee[field] || ""}
        onChange={(value) => handleChange(field, value)}
      />
    );
  }

  if (type === "textarea") {
    return (
      <textarea
        value={editedEmployee[field] || ""}
        onChange={(event) => handleChange(field, event.target.value)}
        className="contract-profile-textarea"
        rows={4}
      />
    );
  }

  return (
    <input
      type={type}
      value={editedEmployee[field] || ""}
      onChange={(event) => handleChange(field, event.target.value)}
      className="contract-profile-input"
    />
  );
};

  /*
  =========================================================
  SELECT
  =========================================================
  */

  const renderSelect = (field, options) => (
    <select
      value={editedEmployee[field] || ""}
      onChange={(event) => handleChange(field, event.target.value)}
      className="contract-profile-input"
    >
      <option value="">Select</option>

      {options.map((option) => (
        <option key={option} value={option}>
          {cleanDisplayLabel(option)}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <Helmet>
        <title>
          Contract of Service Profile | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="contract-service-profile">
        {/* =================================================
            BACK BUTTON
        ================================================= */}

        <button
          type="button"
          className="contract-back-button"
          onClick={() => navigate("/contract-of-service")}
        >
          <ArrowLeft size={18} />
          Back to Contract of Service
        </button>

        {/* =================================================
            PROFILE HEADER
        ================================================= */}

        <ContractServiceProfileHeader
          employee={{
            ...employee,
            fullName,
          }}
          isEditing={isEditing}
          onEdit={handleEdit}
          onCancel={handleCancel}
        />

        {/* =================================================
            PROFILE INFORMATION
        ================================================= */}

        <div className="contract-profile-grid">
          {/* =================================================
              PERSONAL INFORMATION
          ================================================= */}

          <section className="contract-info-card">
            <div className="contract-card-header">
              <h2>Personal Information</h2>
            </div>

            <div className="contract-card-body">
              {!isEditing ? (
                <ContractInfoRow
                  label="Full Name"
                  field="fullName"
                  isEditing={isEditing}
                  displayValue={(field) => fullName || <NotSpecified />}
                  renderInput={renderInput}
                />
              ) : (
                <>
                  <ContractInfoRow
                    label="First Name"
                    field="firstName"
                    isEditing={isEditing}
                    displayValue={displayValue}
                    renderInput={renderInput}
                  />

                  <ContractInfoRow
                    label="Middle Name"
                    field="middleName"
                    isEditing={isEditing}
                    displayValue={displayValue}
                    renderInput={renderInput}
                  />
                  <ContractInfoRow
                    label="Last Name"
                    field="lastName"
                    isEditing={isEditing}
                    displayValue={displayValue}
                    renderInput={renderInput}
                  />
                </>
              )}

              <ContractInfoRow
                label="Sex"
                field="sex"
                options={["Male", "Female"]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="Date of Birth"
                field="dateOfBirth"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Civil Status"
                field="civilStatus"
                options={["Single", "Married", "Widowed", "Separated"]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="TIN ID"
                field="tin"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Eligibility"
                field="eligibility"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />
            </div>
          </section>

          {/* =================================================
              CONTRACT INFORMATION
          ================================================= */}

          <section className="contract-info-card">
            <div className="contract-card-header">
              <h2>Contract Information</h2>
            </div>

            <div className="contract-card-body">
              <ContractInfoRow
                label="Date Hired"
                field="engagementDate"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Date of Separation"
                field="separationDate"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Status"
                field="status"
                options={["Job Order", "Contract of Service"]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="Reason for Separation"
                field="reasonForSeparation"
                options={[
                  "Resignation",
                  "Did Not Renew Contract",
                  "Termination",
                ]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="Remark"
                field="remark"
                type="textarea"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />
            </div>
          </section>

          {/* =================================================
              CONTACT INFORMATION
          ================================================= */}

          <section className="contract-info-card">
            <div className="contract-card-header">
              <h2>Contact Information</h2>
            </div>

            <div className="contract-card-body">
              <ContractInfoRow
                label="Email"
                field="email"
                type="email"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Phone Number"
                field="phoneNumber"
                type="tel"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />
            </div>
          </section>
        </div>

        {/* =================================================
            SAVE / CANCEL
            ONLY VISIBLE IN EDIT MODE
        ================================================= */}

        {isEditing && (
          <div className="contract-save-container">
            <button
              type="button"
              className="contract-cancel-button"
              onClick={handleCancel}
            >
              Cancel
            </button>

            <button
              type="button"
              className="contract-save-button"
              onClick={handleSave}
            >
              Save Changes
            </button>
          </div>
        )}
      </div>
    </>
  );
}
