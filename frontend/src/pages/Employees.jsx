import { useEffect, useState } from "react";

import AddForm from "../components/Addform";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";
import EmployeeLoader from "../components/EmployeeLoader";

import {
  getAllEmployees,
  getDropdownOptions,
} from "../api/employeeApi";

import { Helmet } from "react-helmet-async";

import "../styles/pages/Employees.css";
import "../styles/pages/Dashboard.css";


export default function EmployeesPage() {

  // ==========================================
  // STATE
  // ==========================================

  const [isOpen, setIsOpen] = useState(false);

  const [search, setSearch] = useState("");

  const [operatingUnit, setOperatingUnit] =
    useState("");

  const [status, setStatus] = useState("");

  const [placeOfAssignment, setPlaceOfAssignment] =
    useState("");

  const [sex, setSex] = useState("");

  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  const [
    operatingUnitOptions,
    setOperatingUnitOptions,
  ] = useState([]);

  const [
    statusOptions,
    setStatusOptions,
  ] = useState([]);

  const [
    placeOfAssignmentOptions,
    setPlaceOfAssignmentOptions,
  ] = useState([]);


  // ==========================================
  // LOAD EMPLOYEES
  // ==========================================

  const loadEmployees = () => {

    setLoading(true);

    setError(null);

    getAllEmployees()

      .then((data) => {

        setEmployees(data);

      })

      .catch((err) => {

        setError(err.message);

      })

      .finally(() => {

        setLoading(false);

      });

  };


  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {

    loadEmployees();

    getDropdownOptions()

      .then((data) => {

        setOperatingUnitOptions(
          data.operatingUnits
        );

        setStatusOptions(
          data.employmentStatuses
        );

        setPlaceOfAssignmentOptions(
          data.placesOfAssignment
        );

      })

      .catch((err) => {

        console.error(
          "Failed to load filter options:",
          err
        );

      });

  }, []);


  // ==========================================
  // FRONTEND DELETE
  // ==========================================

  const handleDeleteEmployee = (
    employeeId
  ) => {

    setEmployees(
      (currentEmployees) =>
        currentEmployees.filter(
          (employee) =>
            employee.employee_id !==
            employeeId
        )
    );

  };


  // ==========================================
  // TABLE COLUMNS
  // ==========================================

  const columns = [

    {
      key: "plantilla_item_no",
      label: "Plantilla Item Number",
    },

    {
      key: "position_title",
      label: "Position Title",
    },

    {
      key: "full_name",
      label: "Full Name",
    },

    {
      key: "operating_unit_name",
      label: "Operating Unit",
    },

    {
      key: "place_name",
      label: "Place of Assignment",
    },

    {
      key: "sex",
      label: "Sex",
    },

    {
      key: "origin_appointment",
      label: "Date of Appointment",

      render: (row) =>
        row.origin_appointment
          ? new Date(
              row.origin_appointment
            ).toLocaleDateString()
          : "—",
    },

    {
      key: "employment_status_name",
      label: "Status",
    },

  ];


  // ==========================================
  // FILTER EMPLOYEES
  // ==========================================

  const filteredEmployees =
    employees.filter((employee) => {

      const searchValue =
        search.toLowerCase();


      const matchesSearch =
        !search ||
        employee.full_name
          ?.toLowerCase()
          .includes(searchValue) ||
        employee.plantilla_item_no
          ?.toLowerCase()
          .includes(searchValue);


      const matchesOperatingUnit =
        !operatingUnit ||
        employee.operating_unit_name ===
          operatingUnit;


      const matchesStatus =
        !status ||
        employee.employment_status_name ===
          status;


      const matchesPlaceOfAssignment =
        !placeOfAssignment ||
        employee.place_name ===
          placeOfAssignment;


      const matchesSex =
        !sex ||
        employee.sex === sex;


      return (
        matchesSearch &&
        matchesOperatingUnit &&
        matchesStatus &&
        matchesPlaceOfAssignment &&
        matchesSex
      );

    });


  // ==========================================
  // TOTAL EMPLOYEE COUNT
  //
  // This is based on ALL employees,
  // not the filtered result.
  // ==========================================

  const totalEmployees =
    employees.length;


  // ==========================================
  // EMPLOYEE ADDED
  // ==========================================

  const handleEmployeeAdded = () => {

    loadEmployees();

  };


  // ==========================================
  // RENDER
  // ==========================================

  return (

    <>

      <Helmet>

        <title>
          Employees | DOTr Human Resource
          Information System
        </title>

      </Helmet>


      {loading ? (
        <EmployeeLoader />
      ) : (
        <div className="page-shell">

        <div className="employees-page-header">

          <h2 className="page-title employees-page-title">

            <span>
              Employees
            </span>

            <span className="employees-total-number">
              {totalEmployees}
            </span>

          </h2>

          <button
            type="button"
            className="add-employee-btn"
            onClick={() => setIsOpen(true)}
          >
            + Add Employee
          </button>

        </div>

        {/* ====================================
            EMPLOYEE PAGE
        ==================================== */}

        <div className="employees-page">

          <EmployeeToolbar

            search={search}

            setSearch={setSearch}

            operatingUnit={
              operatingUnit
            }

            setOperatingUnit={
              setOperatingUnit
            }

            status={status}

            setStatus={
              setStatus
            }

            placeOfAssignment={
              placeOfAssignment
            }

            setPlaceOfAssignment={
              setPlaceOfAssignment
            }

            sex={sex}

            setSex={setSex}

            operatingUnitOptions={
              operatingUnitOptions
            }

            statusOptions={
              statusOptions
            }

            placeOfAssignmentOptions={
              placeOfAssignmentOptions
            }

            onAddEmployee={() =>
              setIsOpen(true)
            }

          />


          {/* ==================================
              ERROR
          ================================== */}

          {error ? (

            <p
              className="no-data"
              style={{
                padding: 24,
              }}
            >
              Failed to load employees:{" "}
              {error}
            </p>

          ) : (

            <EmployeeTable

              columns={columns}

              data={filteredEmployees}

              loading={loading}

              onDelete={
                handleDeleteEmployee
              }

            />

          )}


          {/* ==================================
              ADD EMPLOYEE FORM
          ================================== */}

          {isOpen && (

            <AddForm

              onClose={() =>
                setIsOpen(false)
              }

              onEmployeeAdded={
                handleEmployeeAdded
              }

            />

          )}

        </div>

      </div>
      )}
    </>

  );
}