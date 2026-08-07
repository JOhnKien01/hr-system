import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import ProfileHeader from "../components/ProfileHeader";
import ProfileTabs from "../components/ProfileTabs";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import ServiceRecord from "./ServiceRecord";

import { getEmployeeById } from "../api/employeeApi";
import { Helmet } from "react-helmet-async";

import "../styles/pages/EmployeeProfile.css";

export default function EmployeeProfile() {
  // NOTE: route param must be named :id to match this — e.g.
  // <Route path="/employee/:id" element={<EmployeeProfile />} />
  const { id } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("overview");

  const [employeeData, setEmployeeData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getEmployeeById(id)
      .then(setEmployeeData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="employee-profile">
        <p style={{ padding: 24 }}>Loading employee…</p>
      </div>
    );
  }

  if (error || !employeeData) {
    return (
      <div className="employee-profile">
        <button
          onClick={() => navigate("/employees")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "8px 16px",
            marginBottom: "20px",
            background: "transparent",
            border: "none",
            color: "#2563eb",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: "500",
          }}
        >
          <ArrowLeft size={18} />
          Back to Employees
        </button>
        <p style={{ padding: 24 }}>
          {error ? `Failed to load employee: ${error}` : "Employee not found."}
        </p>
      </div>
    );
  }

  // Map the real API response (snake_case) into the shape the profile components expect
  const fullName = [
    employeeData.first_name,
    employeeData.middle_name,
    employeeData.last_name,
  ]
    .filter(Boolean)
    .join(" ");

  const employee = {
    id: employeeData.employee_id,
    fullName,
    initials: fullName
      .split(" ")
      .map((n) => n[0])
      .join(""),
    employeeNo: employeeData.plantilla_item_no,
    position: employeeData.position_title,
    office: employeeData.operating_unit_name,
    salaryGrade: employeeData.salary_grade,
    step: employeeData.step,
    plantillaNo: employeeData.plantilla_item_no,
    status: employeeData.employment_status_name,
    sex: employeeData.sex,
    birthDate: employeeData.date_of_birth
      ? new Date(employeeData.date_of_birth).toLocaleDateString()
      : "N/A",
    civilStatus: employeeData.civil_status_code || "N/A",
    citizenship: employeeData.citizenship_code || "N/A",
 
    tin: employeeData.tin,
    originalAppointment: employeeData.origin_appointment
      ? new Date(employeeData.origin_appointment).toLocaleDateString()
      : "N/A",
    lastPromotion: employeeData.last_promotion
      ? new Date(employeeData.last_promotion).toLocaleDateString()
      : "N/A",
    appointmentStatus: employeeData.employment_status_name,
    level: employeeData.position_level_name,
    type: employeeData.area_type_name,
    operatingUnit: employeeData.operating_unit_name,
    assignment: employeeData.place_name,
    attribution: employeeData.p_pa_attribute,
    email: employeeData.email_address || "N/A",
    contact: employeeData.mobile_number || "N/A",
    address: employeeData.residential_address || "N/A",
    eligibility: employeeData.eligibility,
    // area_name / "Area Code" removed — area_codes never existed as a real
    // table; area_type (shown below as "Type") already covers this.
  };

  return (
    <>
      <Helmet>
        <title>Employee Profile | DOTr Human Resource Information System</title>
      </Helmet>
      <div className="employee-profile">
        <button
          onClick={() => navigate("/employees")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "8px 16px",
            marginBottom: "20px",
            background: "transparent",
            border: "none",
            color: "#2563eb",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: "500",
          }}
        >
          <ArrowLeft size={18} />
          Back to Employees
        </button>

        <ProfileHeader employee={employee} />

        <ProfileTabs activeTab={activeTab} setActiveTab={setActiveTab} />

        {activeTab === "overview" && (
          <div className="profile-grid">
            {/* PERSONAL */}
            <InfoCard title="Personal Information">
              <InfoRow label="Full Name" value={employee.fullName} />
              <InfoRow label="Sex" value={employee.sex} />
              <InfoRow label="Date of Birth" value={employee.birthDate} />
              <InfoRow label="Civil Status" value={employee.civilStatus} />
              <InfoRow label="Citizenship" value={employee.citizenship} />
              <InfoRow label="TIN Number" value={employee.tin} />
              <InfoRow label="Eligibility" value={employee.eligibility} />
            </InfoCard>

            {/* PLANTILLA */}
            <InfoCard title="Plantilla Information">
              <InfoRow label="Plantilla Item No." value={employee.plantillaNo} />
              <InfoRow label="Position Title" value={employee.position} />
              <InfoRow label="Salary Grade" value={employee.salaryGrade} />
              <InfoRow label="Step" value={employee.step} />
              <InfoRow label="Type" value={employee.type} />
              <InfoRow label="Level" value={employee.level} />
            </InfoCard>

            {/* APPOINTMENT */}
            <InfoCard title="Appointment Information">
              <InfoRow label="Original Appointment" value={employee.originalAppointment} />
              <InfoRow label="Last Promotion" value={employee.lastPromotion} />
              <InfoRow label="Employment Status" value={employee.appointmentStatus} />
            </InfoCard>

            {/* ASSIGNMENT */}
            <InfoCard title="Assignment">
              <InfoRow label="Place of Assignment" value={employee.assignment} />
              <InfoRow label="Operating Unit" value={employee.operatingUnit} />
              <InfoRow label="P/P/A Attribution" value={employee.attribution} />
            </InfoCard>

            {/* CONTACT */}
            <InfoCard title="Contact Information">
              <InfoRow label="Email Address" value={employee.email} />
              <InfoRow label="Mobile Number" value={employee.contact} />
              <InfoRow label="Residential Address" value={employee.address} />
            </InfoCard>
          </div>
        )}

        {activeTab === "history" && (
          <ServiceRecord records={employee.serviceRecord} />
        )}
      </div>
    </>
  );
}