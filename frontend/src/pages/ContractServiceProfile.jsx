import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft } from "lucide-react";
import { cleanDisplayLabel } from "../utils/display";

import ContractInfoRow from "../components/ContractInfoRow";
import ContractServiceProfileHeader from "../components/ContractServiceProfileHeader";
import DatePicker from "../components/DatePicker";
import NotSpecified from "../components/NotSpecified";
import LoadStateMessage from "../components/LoadStateMessage";

import {
  getContractEmployeeById,
  updateContractEmployee,
} from "../api/contractApi";

import "../styles/pages/ContractServiceProfile.css";

export default function ContractServiceProfile() {
  const navigate = useNavigate();
  const { employeeId } = useParams();

  /*
  =========================================================
  LOAD — fetch the record from the database so a refresh or
  deep link always shows real data (no reliance on route
  state like the old page).
  =========================================================
  */

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [employee, setEmployee] = useState(null);

  const loadContractEmployee = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await getContractEmployeeById(employeeId);
      setEmployee(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContractEmployee();
  }, [loadContractEmployee]);

  /*
  =========================================================
  EDIT MODE
  =========================================================
  */

  const [isEditing, setIsEditing] = useState(false);

  /*
  =========================================================
  TEMPORARY EDIT DATA
  =========================================================
  */

  const [editedEmployee, setEditedEmployee] = useState(null);

  const handleEdit = () => {
    setEditedEmployee({
      first_name: employee.first_name || "",
      middle_name: employee.middle_name || "",
      last_name: employee.last_name || "",
      sex: employee.sex || "",
      date_of_birth: (employee.date_of_birth || "").slice(0, 10),
      civil_status: employee.civil_status || "",
      citizenship: employee.citizenship || "",
      tin_id: employee.tin_id || "",
      email: employee.email || "",
      contact_number: employee.contact_number || "",
      engagement_date: (employee.engagement_date || "").slice(0, 10),
      separation_date: (employee.separation_date || "").slice(0, 10),
      employment_status_name: employee.employment_status_name || "",
      separation_cause: employee.separation_cause || "",
      eligibility: employee.eligibility || "",
    });
    setIsEditing(true);
  };

  /*
  =========================================================
  CANCEL
  =========================================================
  */

  const handleCancel = () => {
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
  SAVE CHANGES — PUT /employees/contract/:id, then refresh
  the local record from the response.
  =========================================================
  */

  const [saving, setSaving] = useState(false);

  const fullName = employee
    ? [employee.first_name, employee.middle_name, employee.last_name]
        .filter(Boolean)
        .join(" ")
    : "";

  const handleSave = async () => {
    setSaving(true);

    try {
      await updateContractEmployee(employeeId, editedEmployee);

      // Apply the edits locally — no reload needed.
      setEmployee((previous) => ({
        ...previous,
        ...editedEmployee,
        full_name: [
          editedEmployee.first_name,
          editedEmployee.middle_name,
          editedEmployee.last_name,
        ]
          .filter(Boolean)
          .join(" "),
      }));
      setIsEditing(false);
    } catch (err) {
      alert(`Failed to save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  /*
  =========================================================
  DISPLAY VALUE
  =========================================================
  */

  const displayValue = (field) => {
    const source = isEditing ? editedEmployee : employee || {};
    const value = source[field];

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

  // ── LOADING / ERROR / NOT FOUND ──
  if (loading) {
    return (
      <div className="contract-service-profile">
        <LoadStateMessage variant="loading" title="Loading contract record..." />
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="contract-service-profile">
        <button
          type="button"
          className="contract-back-button"
          onClick={() => navigate("/contract-of-service")}
        >
          <ArrowLeft size={18} />
          Back to Contract of Service
        </button>

        <LoadStateMessage
          variant="error"
          title="Couldn't load contract record"
          detail={error}
        />
      </div>
    );
  }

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
              {!isEditing ? (                <ContractInfoRow
                  label="Full Name"
                  field="fullName"
                  isEditing={isEditing}
                  displayValue={() => fullName || <NotSpecified />}
                  renderInput={renderInput}
                />
              ) : (
                <>
                  <ContractInfoRow
                    label="First Name"
                    field="first_name"
                    isEditing={isEditing}
                    displayValue={displayValue}
                    renderInput={renderInput}
                  />

                  <ContractInfoRow
                    label="Middle Name"
                    field="middle_name"
                    isEditing={isEditing}
                    displayValue={displayValue}
                    renderInput={renderInput}
                  />
                  <ContractInfoRow
                    label="Last Name"
                    field="last_name"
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
                field="date_of_birth"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Civil Status"
                field="civil_status"
                options={["Single", "Married", "Widowed", "Separated", "Divorced"]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="TIN ID"
                field="tin_id"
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
                field="engagement_date"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Date of Separation"
                field="separation_date"
                type="date"
                isEditing={isEditing}
                displayValue={displayValue}
                renderInput={renderInput}
              />

              <ContractInfoRow
                label="Status"
                field="employment_status_name"
                options={["Job Order", "Contract of Service"]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
              />

              <ContractInfoRow
                label="Reason for Separation"
                field="separation_cause"
                options={[
                  "Resignation",
                  "Did Not Renew Contract",
                  "Termination",
                ]}
                isEditing={isEditing}
                displayValue={displayValue}
                renderSelect={renderSelect}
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
                field="contact_number"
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
              disabled={saving}
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
