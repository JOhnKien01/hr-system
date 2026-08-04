import { useEffect, useState } from "react";

import AddForm from "../components/Addform";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";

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


      return (
        matchesSearch &&
        matchesOperatingUnit &&
        matchesStatus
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


      <div className="page-shell">

        {/* ====================================
            PAGE TITLE
        ==================================== */}

        <h2 className="page-title employees-page-title">

          <span>
            Employees
          </span>

          <span className="employees-total-number">
            {totalEmployees}
          </span>

        </h2>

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

            operatingUnitOptions={
              operatingUnitOptions
            }

            statusOptions={
              statusOptions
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

    </>

  );
}