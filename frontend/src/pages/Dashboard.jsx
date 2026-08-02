import {Helmet} from "react-helmet-async";
import "../styles/pages/Dashboard.css";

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


  const statistics = {

    totalEmployees: 286,

    permanent: 214,

    vacantPlantilla: 18,

    promotions: 27,

  };

  /*
      Employee Status
  */

  const employeeStatus = {

    labels: [

      "Permanent",

      "Casual",

      "Contractual",

      "Job Order",

    ],

    datasets: [

      {

        data: [

          214,

          31,

          22,

          19,

        ],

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
      Employees by Operating Unit
  */

  const operatingUnitChart = {

    labels: [

      "Administrative",

      "Finance",

      "Human Resource",

      "Legal",

      "Planning",

      "Engineering",

    ],

    datasets: [

      {

        label: "Employees",

        data: [

          41,

          28,

          19,

          12,

          25,

          55,

        ],

        backgroundColor: "#2563eb",

        borderRadius: 8,

      },

    ],

  };

  /*
      Male vs Female
  */

  const genderChart = {

    labels: [

      "Male",

      "Female",

    ],

    datasets: [

      {

        data: [

          156,

          130,

        ],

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
        <title> Overview | DOTr Human Resource Information System</title>
      </Helmet>

    <div className="dashboard">

      {/* HEADER */}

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

      {/* KPI CARDS */}

      <div className="stats-grid">

        <div className="stat-card">

          <div className="stat-icon blue">

            <Users size={30} />

          </div>

          <div>

            <span>Total Employees</span>

            <h2>
              {statistics.totalEmployees}
            </h2>

          </div>

        </div>

        <div className="stat-card">

          <div className="stat-icon green">

            <UserCheck size={30} />

          </div>

          <div>

            <span>Permanent</span>

            <h2>
              {statistics.permanent}
            </h2>

          </div>

        </div>

        <div className="stat-card">

          <div className="stat-icon orange">

            <Briefcase size={30} />

          </div>

          <div>

            <span>Vacant Plantilla</span>

            <h2>
              {statistics.vacantPlantilla}
            </h2>

          </div>

        </div>

        <div className="stat-card">

          <div className="stat-icon purple">

            <TrendingUp size={30} />

          </div>

          <div>

            <span>Promotions This Year</span>

            <h2>
              {statistics.promotions}
            </h2>

          </div>

        </div>

      </div>

      {/* CHARTS GRID */}

      <div className="dashboard-grid">

        {/* Employee Status */}

        <div className="dashboard-card">

          <div className="card-header">
            <h3>Employee Status</h3>
            <span>Distribution</span>
          </div>

          <div className="chart-container">
            <Doughnut
              data={employeeStatus}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    position: "bottom",
                  },
                },
              }}
            />
          </div>

        </div>

        {/* Operating Unit */}

        <div className="dashboard-card">

          <div className="card-header">
            <h3>Employees by Operating Unit</h3>
            <span>Current Workforce</span>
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
              }}
            />

          </div>

        </div>



        {/* Gender */}

        <div className="dashboard-card">

          <div className="card-header">
            <h3>Male vs Female</h3>
            <span>Employee Population</span>
          </div>

          <div className="chart-container">

            <Doughnut
              data={genderChart}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    position: "bottom",
                  },
                },
              }}
            />

          </div>

        </div>

      </div>

      {/* ===========================
          INFORMATION PANELS
      ============================ */}

      <div className="dashboard-bottom">

        {/* Upcoming Birthdays */}

        <div className="dashboard-card">

          <div className="card-header">

            <h3>Upcoming Birthdays</h3>

            <span>This Week</span>

          </div>

          <div className="list-group">

            <div className="list-item">

              <div>

                <h4>Maria Cruz</h4>

                <p>Administrative Officer II</p>

              </div>

              <span>Jul 30</span>

            </div>

            <div className="list-item">

              <div>

                <h4>John Santos</h4>

                <p>Engineer III</p>

              </div>

              <span>Aug 01</span>

            </div>

            <div className="list-item">

              <div>

                <h4>Angela Reyes</h4>

                <p>HR Officer I</p>

              </div>

              <span>Aug 02</span>

            </div>

          </div>

        </div>

        {/* Recent Promotions */}

        <div className="dashboard-card">

          <div className="card-header">

            <h3>Recent Promotions</h3>

            <span>Latest Updates</span>

          </div>

          <div className="list-group">

            <div className="list-item">

              <div>

                <h4>Michael Ramos</h4>

                <p>Administrative Officer III</p>

              </div>

              <span>Jan 15</span>

            </div>

            <div className="list-item">

              <div>

                <h4>Sarah Flores</h4>

                <p>Planning Officer II</p>

              </div>

              <span>Feb 08</span>

            </div>

            <div className="list-item">

              <div>

                <h4>James Mendoza</h4>

                <p>Engineer IV</p>

              </div>

              <span>Mar 12</span>

            </div>

          </div>

        </div>

      </div>

    </div>

    </>
  );

}