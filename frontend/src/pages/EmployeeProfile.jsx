import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  getEmployeeById,
  editEmployee,
  deleteEmployee,
  appendServiceRecord,
  getServiceRecordHistory,
  getDropdownOptions,
} from "../api/employeeApi";
import { ArrowLeft } from "lucide-react";
import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import ProfileHeader from "../components/ProfileHeader";
import ProfileTabs from "../components/ProfileTabs";
import Suspension from "../components/Suspension";
import InfoCard from "../components/InfoCard";
import InfoRow from "../components/InfoRow";
import ServiceRecord from "./ServiceRecord";
import Promote from "../components/Promote";
import PlantillaComboField from "../components/PlantillaComboField";
import NotSpecified from "../components/NotSpecified";
import EmptyStateLabel from "../components/EmptyStateLabel";
import NotFound from "../pages/NotFound";
import { getAppointmentSummary, getEmploymentStatusDisplay } from "../utils/serviceRecord";
import { formatDisplayDate } from "../utils/date";
import { ARCHIVE_TYPES, addArchivedRecord } from "../utils/archiveStore";
import { Helmet } from "react-helmet-async";

import "../styles/pages/EmployeeProfile.css";
import DatePicker from "../components/DatePicker";
import SexRadio from "../components/SexRadio";
import { Field, ComboField } from "../components/FormFields";

// Fixed dropdown options matching the Employee Add Form.
const CIVIL_STATUS_OPTIONS = [
  { value: "Single", label: "Single" },
  { value: "Married", label: "Married" },
  { value: "Widowed", label: "Widowed" },
  { value: "Separated", label: "Separated" },
  { value: "Divorced", label: "Divorced" },
];

const CITIZENSHIP_OPTIONS = [
  { value: "Filipino", label: "Filipino" },
  { value: "Dual Citizenship", label: "Dual Citizenship" },
  { value: "Foreign National", label: "Foreign National" },
];

const SUSPENSION_STORAGE_KEY = "hr-system:suspensions";

function hasSuspensionValues(value) {
  return Boolean(
    value?.start_date ||
      value?.startDate ||
      value?.from_date ||
      value?.fromDate ||
      value?.end_date ||
      value?.endDate ||
      value?.to_date ||
      value?.toDate ||
      value?.remarks,
  );
}

function getStoredSuspension(employeeId) {
  try {
    const storedSuspensions = JSON.parse(
      localStorage.getItem(SUSPENSION_STORAGE_KEY) || "{}",
    );
    return storedSuspensions[employeeId] || null;
  } catch {
    return null;
  }
}

export default function EmployeeProfile() {
  // =========================================================
  // ROUTE
  // =========================================================

  const { id } = useParams();

  const navigate = useNavigate();

  // =========================================================
  // TAB STATE
  // =========================================================

  const [activeTab, setActiveTab] = useState("personal"); // "personal" | "suspension" | "history"

  // =========================================================
  // EDIT STATE
  // =========================================================

  const [editingSection, setEditingSection] = useState(null); // "personal" | "plantilla" | "suspension" | "contact" | null
  const isEditing = Boolean(editingSection);

  // =========================================================
  // SAVE CONFIRMATION STATE
  // =========================================================

  const [showSaveConfirm, setShowSaveConfirm] = useState(false);

  const [showAddSuspensionConfirm, setShowAddSuspensionConfirm] =
    useState(false);

  const [savingChanges, setSavingChanges] = useState(false);

  // =========================================================
  // DELETE CONFIRMATION STATE
  // =========================================================

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [deletingEmployee, setDeletingEmployee] = useState(false);

  // =========================================================
  // PROMOTION FORM STATE
  // =========================================================

  const [showPromoteForm, setShowPromoteForm] = useState(false);
  const [showPromoteConfirm, setShowPromoteConfirm] = useState(false);
  const [pendingPromotionData, setPendingPromotionData] = useState(null);
const [promoting, setPromoting] = useState(false);
  const [promotionError, setPromotionError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // =========================================================
  // SHARED SUCCESS MODAL STATE
  // =========================================================

  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successConfig, setSuccessConfig] = useState({ title: "", message: "", onClose: null });

  // =========================================================
  // EMPLOYEE STATE
  // =========================================================

  const [employeeData, setEmployeeData] = useState(null);

  const [suspensionHistory, setSuspensionHistory] = useState([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  const [serviceRecords, setServiceRecords] = useState(null);

  // =========================================================
  // EDITABLE PERSONAL INFORMATION
  // =========================================================

  const [personalData, setPersonalData] = useState({
    first_name: "",
    middle_name: "",
    last_name: "",
    sex: "",
    date_of_birth: "",
    civil_status_code: "",
    citizenship_code: "",
    tin: "",
    eligibility: "",
  });

  // =========================================================
  // EDITABLE CONTACT INFORMATION
  // =========================================================

  const [contactData, setContactData] = useState({
    email_address: "",
    mobile_number: "",
    residential_address: "",
  });

  const [plantillaData, setPlantillaData] = useState({
    plantillaId: "",
    step: "",
    positionTitle: "",
    salaryGrade: "",
    area: "",
    areaType: "",
    positionLevel: "",
    ppaAttribution: "",
    operatingUnit: "",
    placeOfAssignment: "",
  });
  const [plantillaItems, setPlantillaItems] = useState([]);

  // =========================================================
  // EDITABLE SUSPENSION INFORMATION
  // =========================================================

  const [suspensionData, setSuspensionData] = useState({
    start_date: "",
    end_date: "",
    remarks: "",
  });

  const [showSuspensionDeleteConfirm, setShowSuspensionDeleteConfirm] =
    useState(false);

  const normalizeSuspensionHistory = (value) => {
    if (Array.isArray(value)) {
      return value.filter(Boolean);
    }

    if (value && typeof value === "object") {
      return [value];
    }

    return [];
  };

  useEffect(() => {
    let cancelled = false;
    getDropdownOptions()
      .then((options) => {
        if (!cancelled) setPlantillaItems(options.plantillaItems || []);
      })
      .catch(() => {
        if (!cancelled) setPlantillaItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // =========================================================
  // LOAD EMPLOYEE
  // =========================================================

  useEffect(() => {
    let cancelled = false;

    async function loadEmployee() {
      setLoading(true);

      setError(null);

      try {
        const data = await getEmployeeById(id);

        if (cancelled) return;

        const suspension = data.suspension || getStoredSuspension(id) || [];

        setEmployeeData({ ...data, suspension });
        setSuspensionHistory(normalizeSuspensionHistory(suspension));

        // -----------------------------------------
        // PERSONAL INFORMATION
        // -----------------------------------------

        setPersonalData({
          first_name: data.first_name || "",

          middle_name: data.middle_name || "",

          last_name: data.last_name || "",

          sex: data.sex || "",

          date_of_birth: data.date_of_birth
            ? data.date_of_birth.substring(0, 10)
            : "",

          civil_status_code: data.civil_status_code || "",

          citizenship_code: data.citizenship_code || "",

          tin: data.tin || "",

          eligibility: data.eligibility || "",
        });

        setPlantillaData({
          plantillaId: data.plantilla_id || "",
          step: data.step || "",
          positionTitle: data.position_title || "",
          salaryGrade: data.salary_grade || "",
          area: data.area_name || "",
          areaType: data.area_type_name || "",
          positionLevel: data.position_level_name || "",
          ppaAttribution: data.p_pa_attribute || "",
          operatingUnit: data.operating_unit_name || "",
          placeOfAssignment: data.place_name || "",
        });

        // -----------------------------------------
        // CONTACT INFORMATION
        // -----------------------------------------

        setContactData({
          email_address: data.email_address || "",

          mobile_number: data.mobile_number || "",

          residential_address: data.residential_address || "",
        });

        // -----------------------------------------
        // SUSPENSION INFORMATION
        // -----------------------------------------

        const susp =
          (Array.isArray(suspension) && suspension.length > 0
            ? suspension[0]
            : suspension) || {};

        setSuspensionData({
          start_date:
            susp.start_date ||
            susp.startDate ||
            susp.from_date ||
            susp.fromDate ||
            "",

          end_date:
            susp.end_date || susp.endDate || susp.to_date || susp.toDate || "",

          remarks: susp.remarks || "",
        });
      } catch (err) {
        if (!cancelled) {
          setError(err);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadEmployee();

    return () => {
      cancelled = true;
    };
  }, [id]);

  // =========================================================
  // LOAD SERVICE RECORDS
  // =========================================================
  // Original Appointment / Last Promotion are computed from the actual
  // service-record rows, so load that history alongside the employee and
  // refresh it whenever a record changes (promote, add, or delete).

  useEffect(() => {
    let cancelled = false;

    getServiceRecordHistory(id)
      .then((records) => {
        if (!cancelled) setServiceRecords(Array.isArray(records) ? records : []);
      })
      .catch(() => {
        if (!cancelled) setServiceRecords([]);
      });

    return () => {
      cancelled = true;
    };
  }, [id, refreshKey]);

  // =========================================================
  // HANDLE PERSONAL FIELD CHANGE
  // =========================================================

  const handlePersonalChange = (field, value) => {
    setPersonalData((previous) => ({
      ...previous,
      [field === "civil_status" ? "civil_status_code" : field === "citizenship" ? "citizenship_code" : field]: value,
    }));
  };

  // Shared input/DatePicker onChange — reads name from the event so the
  // same handler works for native inputs (e.name/value) and DatePicker
  // ({ target: { name, value } }).
  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    if (name) handlePersonalChange(name, value);
  };

  // Shared combo/sex onSelect — fires with (name, value).
  const handleFieldSelect = (name, value) => {
    handlePersonalChange(name, value);
  };

  const handlePlantillaSelect = (value) => {
    const item = plantillaItems.find((candidate) => String(candidate.plantilla_id) === String(value));
    if (!item) {
      setPlantillaData((previous) => ({ ...previous, plantillaId: "" }));
      return;
    }

    setPlantillaData((previous) => ({
      ...previous,
      plantillaId: item.plantilla_id,
      positionTitle: item.position_title || "",
      salaryGrade: item.salary_grade_value || "",
      area: item.area_name || item.area_code || "",
      areaType: item.area_type_name || item.area_type_code || "",
      positionLevel: item.position_level_name || item.position_level_code || "",
      ppaAttribution: item.p_pa_attribute || "",
      operatingUnit: item.operating_unit_name || "",
      placeOfAssignment: item.plantilla_place_name || item.place_name || "",
    }));
  };

  const plantillaLookupOptions = plantillaItems.map((item) => ({
    value: item.plantilla_id,
    label: `${item.office_code}-${item.position_code}-${item.item_number}-${item.plantilla_year}`,
  }));

  // =========================================================
  // HANDLE CONTACT FIELD CHANGE
  // =========================================================

  const handleContactChange = (field, value) => {
    setContactData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // =========================================================
  // HANDLE SUSPENSION FIELD CHANGE
  // =========================================================

  const handleSuspensionChange = (field, value) => {
    setSuspensionData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const handleRemoveSuspension = () => {
    setShowSuspensionDeleteConfirm(true);
  };

  const confirmRemoveSuspension = () => {
    const storedSuspensions = JSON.parse(
      localStorage.getItem(SUSPENSION_STORAGE_KEY) || "{}",
    );
    delete storedSuspensions[id];
    localStorage.setItem(
      SUSPENSION_STORAGE_KEY,
      JSON.stringify(storedSuspensions),
    );

    setSuspensionHistory([]);
    setSuspensionData({
      start_date: "",
      end_date: "",
      remarks: "",
    });
    setEmployeeData((previous) =>
      previous
        ? {
            ...previous,
            suspension: [],
          }
        : previous,
    );
    setEditingSection(null);
    setShowSuspensionDeleteConfirm(false);
  };

  // =========================================================
  // EDIT BUTTON
  // =========================================================

  const handleEdit = (section) => {
    setEditingSection(section);
  };

  // =========================================================
  // SAVE PERSONAL + CONTACT
  // =========================================================

  const handleSaveChanges = () => {
    if (
      editingSection === "suspension" &&
      !suspensionHistory.some(hasSuspensionValues) &&
      !hasSuspensionValues(suspension)
    ) {
      setShowAddSuspensionConfirm(true);
      return;
    }

    setShowSaveConfirm(true);
  };

  const confirmSaveChanges = async () => {
    setSavingChanges(true);

    try {
      const payload = {
        ...personalData,
        ...contactData,
        plantillaId: plantillaData.plantillaId,
        step: plantillaData.step,
        start_date: suspensionData.start_date,
        end_date: suspensionData.end_date,
        suspension_remarks: suspensionData.remarks,
      };

      await editEmployee(id, payload);

      if (editingSection === "suspension") {
        const nextSuspensionEntry = {
          start_date: suspensionData.start_date || null,
          end_date: suspensionData.end_date || null,
          remarks: suspensionData.remarks || "",
        };

        const nextHistory = [
          nextSuspensionEntry,
          ...suspensionHistory.filter(Boolean),
        ];

        setSuspensionHistory(nextHistory);
        setEmployeeData((previous) =>
          previous
            ? {
                ...previous,
                suspension: nextHistory,
              }
            : previous,
        );

        const storedSuspensions = JSON.parse(
          localStorage.getItem(SUSPENSION_STORAGE_KEY) || "{}",
        );
        localStorage.setItem(
          SUSPENSION_STORAGE_KEY,
          JSON.stringify({
            ...storedSuspensions,
            [id]: nextHistory,
          }),
        );
      }

      const refreshed = await getEmployeeById(id);

      setEmployeeData(refreshed);
      setSuspensionHistory(normalizeSuspensionHistory(refreshed.suspension));

      setEditingSection(null);

      setShowSaveConfirm(false);
      setShowAddSuspensionConfirm(false);

      setSuccessConfig({
        title: "Changes Saved",
        message: "The employee information has been updated successfully.",
      });
      setShowSuccessModal(true);
    } catch (err) {
      alert(`Failed to save changes: ${err.message}`);
    } finally {
      setSavingChanges(false);
    }
  };

  // =========================================================
  // CANCEL EDIT
  // =========================================================

  const handleCancelEdit = () => {
    if (!employeeData) {
      return;
    }

    setPersonalData({
      first_name: employeeData.first_name || "",

      middle_name: employeeData.middle_name || "",

      last_name: employeeData.last_name || "",

      sex: employeeData.sex || "",

      date_of_birth: employeeData.date_of_birth
        ? employeeData.date_of_birth.substring(0, 10)
        : "",

      civil_status_code: employeeData.civil_status_code || "",

      citizenship_code: employeeData.citizenship_code || "",

      tin: employeeData.tin || "",

      eligibility: employeeData.eligibility || "",
    });

    setPlantillaData({
      plantillaId: employeeData.plantilla_id || "",
      step: employeeData.step || "",
      positionTitle: employeeData.position_title || "",
      salaryGrade: employeeData.salary_grade || "",
      area: employeeData.area_name || "",
      areaType: employeeData.area_type_name || "",
      positionLevel: employeeData.position_level_name || "",
      ppaAttribution: employeeData.p_pa_attribute || "",
      operatingUnit: employeeData.operating_unit_name || "",
      placeOfAssignment: employeeData.place_name || "",
    });

    setContactData({
      email_address: employeeData.email_address || "",

      mobile_number: employeeData.mobile_number || "",

      residential_address: employeeData.residential_address || "",
    });

    const susp =
      (Array.isArray(employeeData.suspension) &&
      employeeData.suspension.length > 0
        ? employeeData.suspension[0]
        : employeeData.suspension) || {};

    setSuspensionData({
      start_date:
        susp.start_date ||
        susp.startDate ||
        susp.from_date ||
        susp.fromDate ||
        "",

      end_date:
        susp.end_date || susp.endDate || susp.to_date || susp.toDate || "",

      remarks: susp.remarks || "",
    });

    setEditingSection(null);
  };

  // =========================================================
  // DELETE EMPLOYEE
  //
  // Mirrors the save-confirmation flow: clicking Delete opens
  // a ConfirmDialog first, the actual API call only fires once
  // the user confirms. On success we navigate back to the list
  // since this profile no longer has anything to show; on
  // failure we reset so the user can retry.
  // =========================================================

  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  const confirmDelete = async () => {
    setDeletingEmployee(true);

    try {
      // Snapshot the employee for the Archive page before the record
      // leaves the active list (restore flow reads this snapshot).
      if (employeeData) {
        addArchivedRecord(ARCHIVE_TYPES.EMPLOYEE, employeeData);
      }

      await deleteEmployee(id);

      // Close the delete confirmation, then show a success message;
      // navigating back to the list happens once the modal closes.
      setShowDeleteConfirm(false);

      setSuccessConfig({
        title: "Employee Deleted",
        message: "The employee record has been deleted successfully.",
        onClose: () => navigate("/employees"),
      });
      setShowSuccessModal(true);
    } catch (err) {
      alert(`Failed to delete employee: ${err.message}`);

      setDeletingEmployee(false);

      setShowDeleteConfirm(false);
    }
  };

  // =========================================================
  // PROMOTION SUCCESS
  // =========================================================

  const handlePromotion = (promotionData) => {
    setPendingPromotionData(promotionData);
    setPromotionError(null);
    setShowPromoteConfirm(true);
  };

  const confirmPromotion = async () => {
    setPromoting(true);
    setPromotionError(null);
    try {
      await appendServiceRecord(id, {
        employmentStatusName: pendingPromotionData.employmentStatus,
        // Salary is only sent when the user entered a new amount — a new
        // promotion means new salary values. If left blank, the salary
        // carries over from the open service record on the backend.
        salary: pendingPromotionData.salary || undefined,
        dateFrom: pendingPromotionData.promotionDate,
        plantillaId: pendingPromotionData.plantillaId || undefined,
        step: pendingPromotionData.step,
      });

      setShowPromoteConfirm(false);
      setShowPromoteForm(false);

      // Refresh employee data + service record history
      const refreshed = await getEmployeeById(id);
      setEmployeeData(refreshed);
      setRefreshKey((k) => k + 1);

      setSuccessConfig({
        title: "Promotion Recorded",
        message: `${employee.fullName}'s promotion has been successfully recorded.`,
      });
      setShowSuccessModal(true);
    } catch (err) {
      setPromotionError(err.message);
    } finally {
      setPromoting(false);
    }
  };

  // =========================================================
  // LOADING
  // =========================================================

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

  // =========================================================
  // ERROR / NOT FOUND
  // =========================================================

  if (error || !employeeData) {
    // The employee doesn't exist (or was deleted) — render the
    // app's 404 page instead of a bare error message.
    if (error?.status === 404) {
      return <NotFound backTo="/employees" backLabel="Back to Employees" />;
    }

    return (
      <div className="employee-profile">
        <button
          onClick={() => navigate("/employees")}
          className="profile-back-button"
        >
          <ArrowLeft size={22} />
          Back to Employees
        </button>

        <p
          style={{
            padding: 24,
          }}
        >
          {error ? `Failed to load employee: ${error.message}` : "Employee not found."}
        </p>
      </div>
    );
  }

  // =========================================================
  // FULL NAME
  // =========================================================

  const fullName = [
    personalData.first_name,

    personalData.middle_name,

    personalData.last_name,
  ]

    .filter(Boolean)

    .join(" ");

  const formatDateValue = (value) => {
    if (!value) {
      return <NotSpecified />;
    }

    const formatted = formatDisplayDate(value);

    return formatted || value;
  };

  const formatTin = (value) => {
    if (!value) return <NotSpecified />;
    const digits = String(value).replace(/\D/g, "");
    if (digits.length === 12) {
      return digits.replace(
        /(\d{3})(\d{3})(\d{3})(\d{3})/,
        "$1-$2-$3-$4",
      );
    }
    return String(value);
  };

  const suspension =
    (Array.isArray(employeeData.suspension) &&
    employeeData.suspension.length > 0
      ? employeeData.suspension[0]
      : employeeData.suspension) || {};

  const suspensionBadgeText =
    activeTab === "suspension"
      ? (suspension.start_date ||
          suspension.startDate ||
          suspension.from_date ||
          suspension.fromDate ||
          suspension.end_date ||
          suspension.endDate ||
          suspension.to_date ||
          suspension.toDate ||
          suspension.remarks)
        ? "Recorded"
        : "No Record"
      : null;

  // =========================================================
  // EMPLOYEE OBJECT
  // =========================================================

  const appointmentSummary = getAppointmentSummary(serviceRecords);

  const employee = {
    id: employeeData.employee_id,

    fullName,

    initials: fullName

      .split(" ")

      .filter(Boolean)

      .map((n) => n[0])

      .join(""),

    employeeNo: employeeData.plantilla_item_no,

    position: employeeData.position_title,

    office: employeeData.operating_unit_name,

    salaryGrade: employeeData.salary_grade,

    step: plantillaData.step,

    plantillaNo: employeeData.plantilla_item_no,

    status: employeeData.employment_status_name,

    sex: personalData.sex,

    birthDate: personalData.date_of_birth
      ? formatDisplayDate(personalData.date_of_birth) || personalData.date_of_birth
      : <NotSpecified />,

    civilStatus: personalData.civil_status_code || <NotSpecified />,

    citizenship: personalData.citizenship_code || <NotSpecified />,

    tin: formatTin(employeeData.tin),

    originalAppointment:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={appointmentSummary.originalAppointment} />,

    lastPromotion:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={appointmentSummary.lastPromotion} />,

    appointmentStatus:
      serviceRecords === null
        ? undefined
        : <EmptyStateLabel value={getEmploymentStatusDisplay(
            employeeData.employment_status_name,
            appointmentSummary.hasServiceRecords,
          )} />,

    level: employeeData.position_level_name,

    type: employeeData.area_type_name,

    operatingUnit: employeeData.operating_unit_name,

    assignment:
      employeeData.place_name ||
      plantillaItems.find(
        (item) => String(item.plantilla_id) === String(plantillaData.plantillaId),
      )?.plantilla_place_name ||
      plantillaData.placeOfAssignment,

    attribution: employeeData.p_pa_attribute,

    email: contactData.email_address || <NotSpecified />,

    contact: contactData.mobile_number || <NotSpecified />,

    address: contactData.residential_address || <NotSpecified />,

    eligibility: personalData.eligibility || <NotSpecified />,
  };

  // =========================================================
  // PAGE
  // =========================================================

  return (
    <>
      <Helmet>
        <title>Personal Information | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="employee-profile">
        {/* =================================================
            BACK TO EMPLOYEES
        ================================================= */}

        <button
          onClick={() => navigate("/employees")}
          className="profile-back-button"
        >
          <ArrowLeft size={22} />
          Back to Employees
        </button>

        {/* =================================================
            PROFILE HEADER
        ================================================= */}

        <ProfileHeader
          employee={employee}
          activeTab={activeTab}
          onEdit={handleEdit}
          editingSection={editingSection}
          onPromote={() => setShowPromoteForm(true)}
          onDelete={handleDelete}
          suspensionBadgeText={suspensionBadgeText}
        />

        {/* =================================================
            PROFILE TABS
        ================================================= */}

        <ProfileTabs activeTab={activeTab} setActiveTab={setActiveTab} />

        {/* =================================================
            OVERVIEW
        ================================================= */}

        {activeTab === "personal" && (
          <div className="personal-info-content">
          <div className="profile-grid">
            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <InfoCard title="Personal Information">
              {editingSection === "personal" ? (
                <>
                  <div className="profile-edit-field">
                    <label>Last Name</label>
                    <Field
                      name="last_name"
                      value={personalData.last_name}
                      onChange={handleFieldChange}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>First Name</label>
                    <Field
                      name="first_name"
                      value={personalData.first_name}
                      onChange={handleFieldChange}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Middle Name</label>
                    <Field
                      name="middle_name"
                      value={personalData.middle_name}
                      onChange={handleFieldChange}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Sex</label>
                    <SexRadio
                      name="sex"
                      value={personalData.sex}
                      onSelect={handleFieldSelect}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Date of Birth</label>
                    <DatePicker
                      type="date"
                      name="date_of_birth"
                      value={personalData.date_of_birth}
                      onChange={handleFieldChange}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Civil Status</label>
                    <ComboField
                      label="Civil Status"
                      name="civil_status"
                      value={personalData.civil_status_code}
                      onSelect={handleFieldSelect}
                      options={CIVIL_STATUS_OPTIONS}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Citizenship</label>
                    <ComboField
                      label="Citizenship"
                      name="citizenship"
                      value={personalData.citizenship_code}
                      onSelect={handleFieldSelect}
                      options={CITIZENSHIP_OPTIONS}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>TIN Number</label>
                    <Field
                      name="tin"
                      value={personalData.tin}
                      onChange={handleFieldChange}
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Eligibility</label>
                    <Field
                      name="eligibility"
                      value={personalData.eligibility}
                      onChange={handleFieldChange}
                    />
                  </div>
                </>
              ) : (
                <>
                  <InfoRow label="Full Name" value={employee.fullName} />

                  <InfoRow label="Sex" value={employee.sex} />

                  <InfoRow label="Date of Birth" value={employee.birthDate} />

                  <InfoRow label="Civil Status" value={employee.civilStatus} />

                  <InfoRow label="Citizenship" value={employee.citizenship} />

                  <InfoRow label="TIN Number" value={employee.tin} />

                  <InfoRow label="Eligibility" value={employee.eligibility} />
                </>
              )}
            </InfoCard>

            {/* =================================================
                PLANTILLA INFORMATION
                READ ONLY
            ================================================= */}

            <InfoCard title="Plantilla Information">
              {editingSection === "plantilla" ? (
                <div className="profile-edit-field plantilla-item-edit-field">
                  <label htmlFor="plantillaId">Plantilla Item No.</label>
                  <PlantillaComboField
                    label=""
                    name="plantillaId"
                    value={plantillaData.plantillaId}
                    onSelect={(_, value) => handlePlantillaSelect(value)}
                    options={plantillaLookupOptions}
                  />
                </div>
              ) : (
                <InfoRow label="Plantilla Item No." value={employee.plantillaNo} />
              )}
              <InfoRow label="Position Title" value={editingSection === "plantilla" ? plantillaData.positionTitle : employee.position} />
              <InfoRow label="Salary Grade" value={editingSection === "plantilla" ? plantillaData.salaryGrade : employee.salaryGrade} />
              <InfoRow label="Area" value={editingSection === "plantilla" ? plantillaData.area : employeeData.area_name} />
              <InfoRow label="Area Type" value={editingSection === "plantilla" ? plantillaData.areaType : employee.type} />
              <InfoRow label="Position Level" value={editingSection === "plantilla" ? plantillaData.positionLevel : employee.level} />
              {editingSection === "plantilla" ? (
                <div className="profile-edit-field">
                  <label htmlFor="plantilla-step">Step</label>
                  <Field
                    id="plantilla-step"
                    name="step"
                    type="number"
                    min="1"
                    value={plantillaData.step}
                    onChange={(event) =>
                      setPlantillaData((previous) => ({
                        ...previous,
                        step: event.target.value,
                      }))
                    }
                  />
                </div>
              ) : (
                <InfoRow label="Step" value={employee.step} />
              )}
              <InfoRow label="Operating Unit" value={editingSection === "plantilla" ? plantillaData.operatingUnit : employee.operatingUnit} />
              <InfoRow
                label="Place of Assignment"
                value={
                  editingSection === "plantilla"
                    ? plantillaData.placeOfAssignment || employee.assignment
                    : employee.assignment
                }
              />
            </InfoCard>

            {/* =================================================
                APPOINTMENT INFORMATION
                READ ONLY
            ================================================= */}

            <InfoCard title="Appointment Information">
              <InfoRow
                label="Original Appointment"
                value={employee.originalAppointment}
              />

              <InfoRow label="Last Promotion" value={employee.lastPromotion} />

              <InfoRow
                label="Employment Status"
                value={employee.appointmentStatus}
              />

           </InfoCard>
            {/* =================================================
                ASSIGNMENT
                READ ONLY
            ================================================= */}

            <InfoCard title="Assignment">
              <InfoRow
                label="Place of Assignment"
                value={employee.assignment}
              />

              <InfoRow label="Operating Unit" value={employee.operatingUnit} />

              <InfoRow label="P/P/A Attribution" value={employee.attribution} />
            </InfoCard>

            {/* =================================================
                CONTACT INFORMATION
            ================================================= */}

            <InfoCard title="Contact Information">
              {editingSection === "contact" ? (
                <>
                  <div className="profile-edit-field">
                    <label>Email Address</label>

                    <input
                      type="email"
                      value={contactData.email_address}
                      onChange={(e) =>
                        handleContactChange("email_address", e.target.value)
                      }
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Mobile Number</label>

                    <input
                      type="text"
                      value={contactData.mobile_number}
                      onChange={(e) =>
                        handleContactChange("mobile_number", e.target.value)
                      }
                    />
                  </div>

                  <div className="profile-edit-field">
                    <label>Residential Address</label>

                    <textarea
                      value={contactData.residential_address}
                      onChange={(e) =>
                        handleContactChange(
                          "residential_address",
                          e.target.value,
                        )
                      }
                      rows={3}
                    />
                  </div>
                </>
              ) : (
                <>
                  <InfoRow label="Email Address" value={employee.email} />

                  <InfoRow label="Mobile Number" value={employee.contact} />

                  <InfoRow
                    label="Residential Address"
                    value={employee.address}
                  />
                </>
              )}
            </InfoCard>
          </div>
          </div>
        )}

        {/* =================================================
            SERVICE HISTORY
        ================================================= */}

        {activeTab === "suspension" && (
          <Suspension
            suspension={suspension}
            suspensionData={suspensionData}
            editing={editingSection === "suspension"}
            onChange={handleSuspensionChange}
            formatDateValue={formatDateValue}
            hasSuspension={Boolean(
              hasSuspensionValues(suspension)
            )}
            suspensionHistory={suspensionHistory}
              onRemove={handleRemoveSuspension}
            onEditToggle={() =>
              setEditingSection((current) =>
                current === "suspension" ? null : "suspension",
              )
            }
          />
        )}

        {activeTab === "history" && (
          <ServiceRecord
            employeeId={id}
            refreshKey={refreshKey}
            onUpdated={() => setRefreshKey((k) => k + 1)}
          />
        )}

        {/* =================================================
            EDIT BUTTONS
        ================================================= */}

        {isEditing && (
          <div className="profile-save-container">
            <button
              type="button"
              className="profile-cancel-button"
              onClick={handleCancelEdit}
            >
              Cancel
            </button>

            <button
              type="button"
              className="profile-save-button"
              onClick={handleSaveChanges}
            >
              <span>Save Changes</span>
            </button>
          </div>
        )}
      </div>

      {/* =====================================================
          SAVE CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={showSaveConfirm}
        title="Save changes?"
        message="This will update this employee's personal and contact information."
        confirmLabel="Save"
        cancelLabel="Cancel"
        danger={false}
        busy={savingChanges}
        onConfirm={confirmSaveChanges}
        onCancel={() => setShowSaveConfirm(false)}
      />

      <ConfirmDialog
        open={showAddSuspensionConfirm}
        title="Add suspension?"
        message="This will add a new suspension record to this employee's profile."
        confirmLabel="Add Suspension"
        cancelLabel="Cancel"
        danger={false}
        busy={savingChanges}
        onConfirm={confirmSaveChanges}
        onCancel={() => setShowAddSuspensionConfirm(false)}
      />

      {/* =====================================================
          DELETE CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete this employee?"
        message="This will remove the employee from active records. This action can be undone by an administrator."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger={true}
        busy={deletingEmployee}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      <ConfirmDialog
        open={showSuspensionDeleteConfirm}
        title="Remove suspension?"
        message="This will remove the suspension from this profile and the employee list."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        danger={true}
        onConfirm={confirmRemoveSuspension}
        onCancel={() => setShowSuspensionDeleteConfirm(false)}
      />

      {/* =====================================================
          PROMOTION FORM
      ===================================================== */}

      {showPromoteForm && (
        <Promote
          employee={employee}
          onClose={() => setShowPromoteForm(false)}
          onSubmit={handlePromotion}
          minPromotionDate={
            (serviceRecords || []).find((record) => !record.date_to)
              ?.date_from?.slice(0, 10) || ""
          }
        />
      )}

      {/* =====================================================
          PROMOTION CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={showPromoteConfirm}
        title={promotionError ? "Failed to record promotion" : "Record this promotion?"}
        message={promotionError || "This will close the current service record and open a new one effective on the promotion date. This action cannot be undone."}
        confirmLabel={promotionError ? "Try Again" : "Confirm Promotion"}
        cancelLabel="Cancel"
        danger={Boolean(promotionError)}
        busy={promoting}
        onConfirm={confirmPromotion}
        onCancel={() => setShowPromoteConfirm(false)}
      />

      {/* =====================================================
          SHARED SUCCESS MODAL
      ===================================================== */}

      <SuccessModal
        open={showSuccessModal}
        title={successConfig.title}
        message={successConfig.message}
        autoCloseMs={2000}
        onClose={() => {
          if (successConfig.onClose) successConfig.onClose();
          setShowSuccessModal(false);
        }}
      />
    </>
  );
}
