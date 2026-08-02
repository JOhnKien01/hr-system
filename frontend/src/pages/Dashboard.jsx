import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";

import {
  Users,
  UserCheck,
  Briefcase,
  TrendingUp,
} from "lucide-react";

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";

import {
  Bar,
  Doughnut,
} from "react-chartjs-2";

import "../styles/pages/Dashboard.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);

export default function Dashboard() {

  /*
  =========================================================
  INITIAL DASHBOARD DATA
  =========================================================

  These values are currently sample data.

  Later, these values will come from:
  
  Backend API
      ↓
  Database
  */

  const [statistics, setStatistics] = useState({
    totalEmployees: 286,
    permanent: 214,
    vacantPlantilla: 18,
    promotions: 27,
  });

  /*
  =========================================================
  EMPLOYEE STATUS
  =========================================================
  */

  const [employeeStatus, setEmployeeStatus] = useState([
    {
      label: "Permanent",
      count: 214,
    },
    {
      label: "Casual",
      count: 31,
    },
    {
      label: "Contractual",
      count: 22,
    },
    {
      label: "Job Order",
      count: 19,
    },
  ]);

  /*
  =========================================================
  OPERATING UNITS
  =========================================================
  */

  const [operatingUnits, setOperatingUnits] = useState([
    {
      label: "Administrative",
      count: 41,
    },
    {
      label: "Finance",
      count: 28,
    },
    {
      label: "Human Resource",
      count: 19,
    },
    {
      label: "Legal",
      count: 12,
    },
    {
      label: "Planning",
      count: 25,
    },
    {
      label: "Engineering",
      count: 55,
    },
  ]);

  /*
  =========================================================
  GENDER
  =========================================================
  */

  const [gender, setGender] = useState([
    {
      label: "Male",
      count: 156,
    },
    {
      label: "Female",
      count: 130,
    },
  ]);

  /*
  =========================================================
  UPCOMING BIRTHDAYS
  =========================================================
  */

  const [upcomingBirthdays, setUpcomingBirthdays] = useState([
    {
      id: "EMP001",
      name: "Maria Cruz",
      position: "Administrative Officer II",
      date: "Jul 30",
    },
    {
      id: "EMP002",
      name: "John Santos",
      position: "Engineer III",
      date: "Aug 01",
    },
    {
      id: "EMP003",
      name: "Angela Reyes",
      position: "HR Officer I",
      date: "Aug 02",
    },
    {
      id: "EMP004",
      name: "Robert Garcia",
      position: "Planning Officer II",
      date: "Aug 03",
    },
    {
      id: "EMP005",
      name: "Catherine Lopez",
      position: "Administrative Officer III",
      date: "Aug 04",
    },
    {
      id: "EMP006",
      name: "Daniel Torres",
      position: "Engineer II",
      date: "Aug 05",
    },
  ]);

  /*
  =========================================================
  RECENT PROMOTIONS
  =========================================================
  */

  const [recentPromotions, setRecentPromotions] = useState([
    {
      id: "EMP007",
      name: "Michael Ramos",
      position: "Administrative Officer III",
      date: "Jan 15",
    },
    {
      id: "EMP008",
      name: "Sarah Flores",
      position: "Planning Officer II",
      date: "Feb 08",
    },
    {
      id: "EMP009",
      name: "James Mendoza",
      position: "Engineer IV",
      date: "Mar 12",
    },
    {
      id: "EMP010",
      name: "Patricia Reyes",
      position: "Finance Officer III",
      date: "Apr 05",
    },
    {
      id: "EMP011",
      name: "Mark Dela Cruz",
      position: "Administrative Officer II",
      date: "May 21",
    },
    {
      id: "EMP012",
      name: "Jennifer Santos",
      position: "HR Officer II",
      date: "Jun 10",
    },
  ]);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  /*
  =========================================================
  DATABASE / API CONNECTION
  =========================================================

  When your backend is ready, uncomment the fetch code
  below and change the API URL if necessary.

  Expected endpoint:

  GET http://localhost:5000/api/dashboard
  */

  useEffect(() => {

    async function loadDashboard() {

      try {

        /*
        =====================================================
        TEMPORARILY DISABLED

        When backend is ready:

        const response = await fetch(
          "http://localhost:5000/api/dashboard"
        );

        if (!response.ok) {
          throw new Error(
            "Failed to fetch dashboard data"
          );
        }

        const data = await response.json();

        setStatistics(data.statistics);
        setEmployeeStatus(data.employeeStatus);
        setOperatingUnits(data.operatingUnits);
        setGender(data.gender);
        setUpcomingBirthdays(
          data.upcomingBirthdays
        );
        setRecentPromotions(
          data.recentPromotions
        );
        =====================================================
        */

      } catch (error) {

        console.error(
          "Dashboard loading error:",
          error
        );

        setError(
          "Unable to load dashboard data."
        );

      } finally {

        setLoading(false);

      }

    }

    loadDashboard();

  }, []);

  /*
  =========================================================
  EMPLOYEE STATUS CHART
  =========================================================
  */

  const employeeStatusChart = {

    labels: employeeStatus.map(
      (item) => item.label
    ),

    datasets: [
      {
        data: employeeStatus.map(
          (item) => item.count
        ),

        backgroundColor: [
          "#2563eb",
          "#22c55e",
          "#f59e0b",
          "#ef4444",
        ],

        borderWidth: 0,
      },
    ],

  };

  /*
  =========================================================
  OPERATING UNIT CHART
  =========================================================
  */

  const operatingUnitChart = {

    labels: operatingUnits.map(
      (item) => item.label
    ),

    datasets: [
      {
        label: "Employees",

        data: operatingUnits.map(
          (item) => item.count
        ),

        backgroundColor: "#2563eb",

        borderRadius: 8,
      },
    ],

  };

  /*
  =========================================================
  GENDER CHART
  =========================================================
  */

  const genderChart = {

    labels: gender.map(
      (item) => item.label
    ),

    datasets: [
      {
        data: gender.map(
          (item) => item.count
        ),

        backgroundColor: [
          "#2563eb",
          "#ec4899",
        ],

        borderWidth: 0,
      },
    ],

  };

  return (

    <>
      <Helmet>
        <title>
          Overview | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="dashboard">

        {/* =================================================
            HEADER
        ================================================= */}

        <div className="dashboard-header">

          <div>

            <h1>
              Human Resource Overview
            </h1>

            <p>
              Monitor workforce information,
              Plantilla Positions, Employee
              Distribution, and Organizational
              Statistics.
            </p>

          </div>

        </div>


        {/* =================================================
            LOADING
        ================================================= */}

        {loading && (
          <div className="dashboard-loading">
            Loading dashboard...
          </div>
        )}


        {/* =================================================
            ERROR
        ================================================= */}

        {error && (
          <div className="dashboard-error">
            {error}
          </div>
        )}


        {/* =================================================
            KPI CARDS
        ================================================= */}

        <div className="stats-grid">

          {/* TOTAL EMPLOYEES */}

          <div className="stat-card">

            <div className="stat-icon blue">

              <Users size={30} />

            </div>

            <div>

              <span>
                Total Employees
              </span>

              <h2>
                {statistics.totalEmployees}
              </h2>

            </div>

          </div>


          {/* PERMANENT */}

          <div className="stat-card">

            <div className="stat-icon green">

              <UserCheck size={30} />

            </div>

            <div>

              <span>
                Permanent
              </span>

              <h2>
                {statistics.permanent}
              </h2>

            </div>

          </div>


          {/* VACANT PLANTILLA */}

          <div className="stat-card">

            <div className="stat-icon orange">

              <Briefcase size={30} />

            </div>

            <div>

              <span>
                Vacant Plantilla
              </span>

              <h2>
                {statistics.vacantPlantilla}
              </h2>

            </div>

          </div>


          {/* PROMOTIONS */}

          <div className="stat-card">

            <div className="stat-icon purple">

              <TrendingUp size={30} />

            </div>

            <div>

              <span>
                Promotions This Year
              </span>

              <h2>
                {statistics.promotions}
              </h2>

            </div>

          </div>

        </div>


        {/* =================================================
            CHARTS GRID
        ================================================= */}

        <div className="dashboard-grid">


          {/* =================================================
              EMPLOYEE STATUS
          ================================================= */}

          <div className="dashboard-card">

            <div className="card-header">

              <h3>
                Employee Status
              </h3>

              <span>
                Distribution
              </span>

            </div>

            <div className="chart-container">

              <Doughnut

                data={employeeStatusChart}

                options={{

                  responsive: true,

                  maintainAspectRatio: false,

                  plugins: {

                    legend: {

                      position: "bottom",

                      labels: {

                        font: {
                          family: "Arial",
                          size: 13,
                        },

                        padding: 15,

                      },

                    },

                  },

                }}

              />

            </div>

          </div>


          {/* =================================================
              EMPLOYEES BY OPERATING UNIT
          ================================================= */}

          <div className="dashboard-card">

            <div className="card-header">

              <h3>
                Employees by Operating Unit
              </h3>

              <span>
                Current Workforce
              </span>

            </div>

            <div className="chart-container">

              <Bar

                data={operatingUnitChart}

                options={{

                  responsive: true,

                  maintainAspectRatio: false,

                  plugins: {

                    legend: {

                      display: false,

                    },

                  },

                  scales: {

                    x: {

                      ticks: {

                        font: {
                          family: "Arial",
                        },

                      },

                    },

                    y: {

                      beginAtZero: true,

                      ticks: {

                        font: {
                          family: "Arial",
                        },

                      },

                    },

                  },

                }}

              />

            </div>

          </div>

        </div>


        {/* =================================================
            INFORMATION PANELS
        ================================================= */}

        <div className="dashboard-bottom">


          {/* =================================================
              MALE VS FEMALE
          ================================================= */}

          <div className="dashboard-card">

            <div className="card-header">

              <h3>
                Male vs Female
              </h3>

              <span>
                Employee Population
              </span>

            </div>

            <div className="chart-container gender-chart-container">

              <Doughnut

                data={genderChart}

                options={{

                  responsive: true,

                  maintainAspectRatio: false,

                  layout: {

                    padding: {

                      top: 10,

                      bottom: 15,

                      left: 10,

                      right: 10,

                    },

                  },

                  plugins: {

                    legend: {

                      position: "bottom",

                      align: "center",

                      labels: {

                        usePointStyle: true,

                        pointStyle: "circle",

                        padding: 18,

                        boxWidth: 10,

                        boxHeight: 10,

                        font: {

                          family: "Arial",

                          size: 13,

                          weight: "600",

                        },

                      },

                    },

                  },

                }}

              />

            </div>

          </div>


          {/* =================================================
              UPCOMING BIRTHDAYS
          ================================================= */}

          <div className="dashboard-card">

            <div className="card-header">

              <h3>
                Upcoming Birthdays
              </h3>

              <span>
                This Week
              </span>

            </div>

            <div className="list-group">

              {upcomingBirthdays.length > 0 ? (

                upcomingBirthdays.map(
                  (employee) => (

                    <div
                      className="list-item"
                      key={employee.id}
                    >

                      <div>

                        <h4>
                          {employee.name}
                        </h4>

                        <p>
                          {employee.position}
                        </p>

                      </div>

                      <span>
                        {employee.date}
                      </span>

                    </div>

                  )
                )

              ) : (

                <div className="empty-list">
                  No upcoming birthdays.
                </div>

              )}

            </div>

          </div>


          {/* =================================================
              RECENT PROMOTIONS
          ================================================= */}

          <div className="dashboard-card">

            <div className="card-header">

              <h3>
                Recent Promotions
              </h3>

              <span>
                Latest Updates
              </span>

            </div>

            <div className="list-group">

              {recentPromotions.length > 0 ? (

                recentPromotions.map(
                  (employee) => (

                    <div
                      className="list-item"
                      key={employee.id}
                    >

                      <div>

                        <h4>
                          {employee.name}
                        </h4>

                        <p>
                          {employee.position}
                        </p>

                      </div>

                      <span>
                        {employee.date}
                      </span>

                    </div>

                  )
                )

              ) : (

                <div className="empty-list">
                  No recent promotions.
                </div>

              )}

            </div>

          </div>

        </div>

      </div>

    </>

  );

}