import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import ProfileHeader from "../components/ProfileHeader";
import ProfileTabs from "../components/ProfileTabs";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import { employees } from "../data/employees";

import "../styles/pages/EmployeeProfile.css";

export default function EmployeeProfile() {

    const { itemNumber } = useParams();
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState("overview");

    // Find the employee from the data
    const employeeData = employees.find(emp => emp.itemNumber === itemNumber);

    // Fallback data if employee not found
    const employee = employeeData ? {
        id: employeeData.id || 1,
        fullName: employeeData.fullname || "Unknown",
        initials: employeeData.fullname?.split(" ").map(n => n[0]).join("") || "?",
        employeeNo: employeeData.itemNumber || "N/A",
        position: employeeData.position || "N/A",
        office: employeeData.operatingUnit || "N/A",
        salaryGrade: "N/A",
        step: "N/A",
        plantillaNo: employeeData.itemNumber || "N/A",
        status: employeeData.status || "N/A",
        sex: employeeData.sex || "N/A",
        birthDate: "N/A",
        civilStatus: "N/A",
        citizenship: "Filipino",
        tin: "N/A",
        originalAppointment: employeeData.dateAppointment || "N/A",
        lastPromotion: "N/A",
        appointmentStatus: employeeData.status || "N/A",
        level: "N/A",
        type: "N/A",
        operatingUnit: employeeData.operatingUnit || "N/A",
        assignment: employeeData.placeofAssignment || "N/A",
        attribution: employeeData.attribution ||"N/A",
        email: "N/A",
        contact: "N/A",
        address: "N/A",
        code: employeeData.code ||"N/A",
        eligibility: employeeData.eligible || "N/A",


    } : {
        id: 1,
        fullName: "Employee Not Found",
        initials: "?",
        employeeNo: "N/A",
        position: "N/A",
        office: "N/A",
        salaryGrade: "N/A",
        step: "N/A",
        plantillaNo: "N/A",
        status: "N/A",
        sex: "N/A",
        birthDate: "N/A",
        civilStatus: "N/A",
        citizenship: "N/A",
        tin: "N/A",
        originalAppointment: "N/A",
        lastPromotion: "N/A",
        appointmentStatus: "N/A",
        level: "N/A",
        type: "N/A",
        operatingUnit: "N/A",
        assignment: "N/A",
        attribution: "N/A",
        email: "N/A",
        contact: "N/A",
        address: "N/A"
    };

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
                    fontWeight: "500"
                }}
            >
                <ArrowLeft size={18} />
                Back to Employees
            </button>

            <ProfileHeader employee={employee} />

            <ProfileTabs
                activeTab={activeTab}
                setActiveTab={setActiveTab}
            />

            {activeTab === "overview" && (

                <div className="profile-grid">

                    {/* PERSONAL */}

                    <InfoCard title="Personal Information">

                        <InfoRow
                            label="Full Name"
                            value={employee.fullName}
                        />

                        <InfoRow
                            label="Sex"
                            value={employee.sex}
                        />

                        <InfoRow
                            label="Date of Birth"
                            value={employee.birthDate}
                        />

                        <InfoRow
                            label="Civil Status"
                            value={employee.civilStatus}
                        />

                        <InfoRow
                            label="Citizenship"
                            value={employee.citizenship}
                        />

                        <InfoRow
                            label= "TIN Number"
                            value= {employee.tin}
                        />

                        <InfoRow
                            label= "Eligibility"
                            value= {employee.eligibility}
                        />

                    </InfoCard>

                    {/* PLANTILLA */}

                    <InfoCard title="Plantilla Information">

                        <InfoRow
                            label="Plantilla Item No."
                            value={employee.plantillaNo}
                        />

                        <InfoRow
                            label="Position Title"
                            value={employee.position}
                        />

                        <InfoRow
                            label="Salary Grade"
                            value={employee.salaryGrade}
                        />

                        <InfoRow
                            label="Step"
                            value={employee.step}
                        />

                        <InfoRow
                            label="Area Code"
                            value={employee.code}
                        />

                        <InfoRow
                            label="Type"
                            value={employee.type}
                        />

                        <InfoRow
                            label="Level"
                            value={employee.level}
                        />

                    </InfoCard>

                    {/* APPOINTMENT */}

                    <InfoCard title="Appointment Information">

                        <InfoRow
                            label="Original Appointment"
                            value={employee.originalAppointment}
                        />

                        <InfoRow
                            label="Last Promotion"
                            value={employee.lastPromotion}
                        />

                        <InfoRow
                            label="Employment Status"
                            value={employee.appointmentStatus}
                        />

                    </InfoCard>

                    {/* ASSIGNMENT */}

                    <InfoCard title="Assignment">

                        <InfoRow
                            label="Place of Assignment"
                            value={employee.assignment}
                        />
                       
                        <InfoRow
                            label="Operating Unit"
                            value={employee.operatingUnit}
                        />

                        <InfoRow
                            label="P/P/A Attribution"
                            value={employee.attribution}
                        />

                    </InfoCard>



                    {/* CONTACT */}

                    <InfoCard title="Contact Information">

                        <InfoRow
                            label="Email Address"
                            value={employee.email}
                        />

                        <InfoRow
                            label="Mobile Number"
                            value={employee.contact}
                        />

                        <InfoRow
                            label="Residential Address"
                            value={employee.address}
                        />

                    </InfoCard>

                </div>

            )}

            {activeTab === "history" && (

                <div className="history-panel">

                    <div className="history-card">

                        <h3>Employment History</h3>

                        <div className="timeline">

                            <div className="timeline-item">

                                <span className="timeline-date">
                                    January 15, 2023
                                </span>

                                <div className="timeline-content">

                                    <h4>Promoted</h4>

                                    <p>
                                        Promoted to Administrative Officer II.
                                    </p>

                                </div>

                            </div>

                            <div className="timeline-item">

                                <span className="timeline-date">
                                    June 3, 2018
                                </span>

                                <div className="timeline-content">

                                    <h4>Original Appointment</h4>

                                    <p>
                                        Joined the Department of Transportation.
                                    </p>

                                </div>

                            </div>

                        </div>

                    </div>

                </div>

            )}

        </div>

    );

}