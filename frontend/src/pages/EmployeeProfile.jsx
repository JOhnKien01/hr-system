import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Save,
} from "lucide-react";


import ProfileHeader from "../components/ProfileHeader";
import ProfileTabs from "../components/ProfileTabs";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import ServiceRecord from "./ServiceRecord";


import { getEmployeeById } from "../api/employeeApi";
import { Helmet } from "react-helmet-async";


import "../styles/pages/EmployeeProfile.css";


export default function EmployeeProfile() {


  /*
  =========================================================
  ROUTE
  =========================================================
  */

  const { id } = useParams();

  const navigate = useNavigate();


  /*
  =========================================================
  TAB STATE
  =========================================================
  */

  const [activeTab, setActiveTab] =
    useState("overview");


  /*
  =========================================================
  EDIT STATE
  =========================================================
  */

  const [isEditing, setIsEditing] =
    useState(false);


  /*
  =========================================================
  EMPLOYEE STATE
  =========================================================
  */

  const [employeeData, setEmployeeData] =
    useState(null);


  const [loading, setLoading] =
    useState(true);


  const [error, setError] =
    useState(null);


  /*
  =========================================================
  LOAD EMPLOYEE
  =========================================================
  */

  useEffect(() => {

    setLoading(true);

    setError(null);

    getEmployeeById(id)

      .then(setEmployeeData)

      .catch((err) => {

        setError(err.message);

      })

      .finally(() => {

        setLoading(false);

      });

  }, [id]);


  /*
  =========================================================
  EDIT BUTTON
  =========================================================
  */

  const handleEdit = () => {

    setIsEditing(
      (previous) => !previous
    );

  };


  /*
  =========================================================
  SAVE CHANGES
  =========================================================
  */

  const handleSaveChanges = () => {

    /*
      Temporary save function.

      Later, this can be connected
      to your update employee API.
    */

    console.log(
      "Saving changes for employee:",
      employeeData
    );


    alert(
      "Changes saved successfully."
    );


    /*
      Exit editing mode after saving.
    */

    setIsEditing(false);

  };


  /*
  =========================================================
  LOADING
  =========================================================
  */

  if (loading) {

    return (

      <div className="employee-profile">

        <p
          style={{
            padding: 24,
          }}
        >

          Loading employee…

        </p>

      </div>

    );

  }


  /*
  =========================================================
  ERROR / NOT FOUND
  =========================================================
  */

  if (error || !employeeData) {

    return (

      <div className="employee-profile">


        <button
          onClick={() =>
            navigate("/employees")
          }
          className="profile-back-button"
        >

          <ArrowLeft size={18} />

          Back to Employees

        </button>


        <p
          style={{
            padding: 24,
          }}
        >

          {error
            ? `Failed to load employee: ${error}`
            : "Employee not found."}

        </p>


      </div>

    );

  }


  /*
  =========================================================
  FULL NAME
  =========================================================
  */

  const fullName = [

    employeeData.first_name,

    employeeData.middle_name,

    employeeData.last_name,

  ]

    .filter(Boolean)

    .join(" ");


  /*
  =========================================================
  EMPLOYEE OBJECT
  =========================================================
  */

  const employee = {

    id:
      employeeData.employee_id,


    fullName,


    initials: fullName

      .split(" ")

      .map(
        (n) => n[0]
      )

      .join(""),


    employeeNo:
      employeeData.plantilla_item_no,


    position:
      employeeData.position_title,


    office:
      employeeData.operating_unit_name,


    salaryGrade:
      employeeData.salary_grade,


    step:
      employeeData.step,


    plantillaNo:
      employeeData.plantilla_item_no,


    status:
      employeeData.employment_status_name,


    sex:
      employeeData.sex,


    birthDate:
      employeeData.date_of_birth

        ? new Date(
            employeeData.date_of_birth
          ).toLocaleDateString()

        : "N/A",


    civilStatus:
      employeeData.civil_status_code ||
      "N/A",


    citizenship:
      employeeData.citizenship_code ||
      "N/A",


    tin:
      employeeData.tin,


    originalAppointment:
      employeeData.origin_appointment

        ? new Date(
            employeeData.origin_appointment
          ).toLocaleDateString()

        : "N/A",


    lastPromotion:
      employeeData.last_promotion

        ? new Date(
            employeeData.last_promotion
          ).toLocaleDateString()

        : "N/A",


    appointmentStatus:
      employeeData.employment_status_name,


    level:
      employeeData.position_level_name,


    type:
      employeeData.area_type_name,


    operatingUnit:
      employeeData.operating_unit_name,


    assignment:
      employeeData.place_name,


    attribution:
      employeeData.p_pa_attribute,


    email:
      employeeData.email_address ||
      "N/A",


    contact:
      employeeData.mobile_number ||
      "N/A",


    address:
      employeeData.residential_address ||
      "N/A",


    eligibility:
      employeeData.eligibility,

  };


  /*
  =========================================================
  PAGE
  =========================================================
  */

  return (

    <>


      {/* =================================================
          PAGE TITLE
      ================================================= */}

      <Helmet>

        <title>
          Employee Profile | DOTr Human Resource Information System
        </title>

      </Helmet>


      <div className="employee-profile">


        {/* =================================================
            BACK TO EMPLOYEES
        ================================================= */}

        <button
          onClick={() =>
            navigate("/employees")
          }
          className="profile-back-button"
        >

          <ArrowLeft size={18} />

          Back to Employees

        </button>


        {/* =================================================
            PROFILE HEADER
        ================================================= */}

        <ProfileHeader
          employee={employee}
          onEdit={handleEdit}
          isEditing={isEditing}
        />


        {/* =================================================
            PROFILE TABS
        ================================================= */}

        <ProfileTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />


        {/* =================================================
            OVERVIEW
        ================================================= */}

        {activeTab === "overview" && (

          <div className="profile-grid">


            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <InfoCard
              title="Personal Information"
            >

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
                label="TIN Number"
                value={employee.tin}
              />


              <InfoRow
                label="Eligibility"
                value={employee.eligibility}
              />

            </InfoCard>


            {/* =================================================
                PLANTILLA INFORMATION
            ================================================= */}

            <InfoCard
              title="Plantilla Information"
            >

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
                label="Type"
                value={employee.type}
              />


              <InfoRow
                label="Level"
                value={employee.level}
              />

            </InfoCard>


            {/* =================================================
                APPOINTMENT INFORMATION
            ================================================= */}

            <InfoCard
              title="Appointment Information"
            >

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


            {/* =================================================
                ASSIGNMENT
            ================================================= */}

            <InfoCard
              title="Assignment"
            >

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


            {/* =================================================
                CONTACT INFORMATION
            ================================================= */}

            <InfoCard
              title="Contact Information"
            >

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


        {/* =================================================
            SERVICE HISTORY
        ================================================= */}

        {activeTab === "history" && (

          <ServiceRecord
            records={employee.serviceRecord}
          />

        )}


        {/* =================================================
            SAVE CHANGES
            ONLY VISIBLE WHEN EDITING
        ================================================= */}

        {isEditing && (

          <div className="profile-save-container">

            <button
              type="button"
              className="profile-save-button"
              onClick={handleSaveChanges}
            >

              <Save size={18} />

              <span>
                Save Changes
              </span>

            </button>

          </div>

        )}


      </div>

    </>

  );

}