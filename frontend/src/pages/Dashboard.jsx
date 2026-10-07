import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import DashboardLoader from "../components/DashboardLoader";
import BirthdayCalendar from "../components/BirthdayCalendar";
import FilterDropdown from "../components/FilterDropdown";
import LoadStateMessage from "../components/LoadStateMessage";
import EmptyState from "../components/EmptyState";
import { useAutoRefresh } from "../utils/useAutoRefresh";

import { Users, UserCheck, Briefcase, TrendingUp } from "lucide-react";

// Builds display initials from a full name (e.g. "Juan Dela Cruz" -> "JC").
const getInitials = (name) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] ?? "";
  return (first + last).toUpperCase();
};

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

import { Bar, Doughnut } from "react-chartjs-2";

import { getAllEmployees, getDashboardStats } from "../api/employeeApi";

import "../styles/pages/Dashboard.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
);

const statusColors = {
  "Unspecified": "#2563eb",
  "Job Order": "#16a34a",
  "Permanent": "#ea580c",
  "Casual": "#ef4444",
  "Contract of Service": "#7c3aed",
};

const genderColors = {
  "Male": "#2563eb",
  "Female": "#ec4899",
};

const getStatusColor = (label) => statusColors[label] || "#6b7280";
const getGenderColor = (label) => genderColors[label] || "#6b7280";

export default function Dashboard() {
  const [statistics, setStatistics] = useState({
    totalEmployees: 0,
    officialCount: 0,
    contractCount: 0,
    vacantPlantilla: 0,
    promotions: 0,
  });

  const [employeeStatus, setEmployeeStatus] = useState([]);
  const [placesOfAssignment, setPlacesOfAssignment] = useState([]);
  const [gender, setGender] = useState([]);
  const [upcomingBirthdays, setUpcomingBirthdays] = useState([]);
  const [recentPromotions, setRecentPromotions] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Place-of-assignment filter for birthdays. The birthday payload has no
  // place field, so personnel_id -> place_name is looked up once from the
  // existing /employees endpoint (no backend changes).
  const [employeePlaces, setEmployeePlaces] = useState({});
  const [placeFilter, setPlaceFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    getAllEmployees()
      .then((rows) => {
        if (cancelled) return;
        const map = {};
        rows.forEach((row) => {
          if (row.place_name) map[row.employee_id] = row.place_name;
        });
        setEmployeePlaces(map);
      })
      .catch(() => {
        // Optional enrichment — the dashboard still works without it.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const placeFilterOptions = useMemo(
    () =>
      [...new Set(Object.values(employeePlaces))]
        .sort()
        .map((place) => ({ value: place, label: place })),
    [employeePlaces],
  );

  const filteredBirthdays = useMemo(() => {
    if (!placeFilter) return upcomingBirthdays;
    return upcomingBirthdays.filter((b) => employeePlaces[b.id] === placeFilter);
  }, [upcomingBirthdays, placeFilter, employeePlaces]);

  // Loads dashboard stats. Pass { silent: true } for background auto-refresh
  // polls so they don't show the loader or replace live data with an error.
  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);

    try {
      const data = await getDashboardStats();

      setStatistics(data.statistics);
      setEmployeeStatus(data.employeeStatus ?? []);
      setPlacesOfAssignment(data.placesOfAssignment ?? []);
      setGender(data.gender ?? []);
      setUpcomingBirthdays(data.upcomingBirthdays);
      setRecentPromotions(data.recentPromotions);

      if (!silent) setError(null);
    } catch (err) {
      if (!silent) {
        console.error("Dashboard loading error:", err);
        setError(err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboard();
  }, [loadDashboard]);

  // Auto-refresh in the background (30s) without flashing the loader.
  const isRefreshing = useAutoRefresh(() => loadDashboard({ silent: true }));

  useEffect(() => {
  window.dispatchEvent(
    new CustomEvent("dashboard-refresh-status", {
      detail: {
        active: isRefreshing,
      },
    })
  );
}, [isRefreshing]);

  const employeeStatusChart = {
    labels: employeeStatus.map((item) => item.label),
    datasets: [
      {
        data: employeeStatus.map((item) => item.count),
        backgroundColor: ["#2563eb", "#22c55e", "#f59e0b", "#ef4444"],
        borderWidth: 0,
      },
    ],
  };

  const placeOfAssignmentChart = {
    labels: placesOfAssignment.map((item) => item.label),
    datasets: [
      {
        label: "Employees",
        data: placesOfAssignment.map((item) => item.count),
        backgroundColor: "#2563eb",
        borderRadius: 8,
      },
    ],
  };

  const genderChart = {
    labels: gender.map((item) => item.label),
    datasets: [
      {
        data: gender.map((item) => item.count),
        backgroundColor: ["#2563eb", "#ec4899"],
        borderWidth: 0,
      },
    ],
  };

  return (
    <>
      <Helmet>
        <title>Overview | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="dashboard">
        <div className="dashboard-header">
          <div>
            <h1>
              Human Resource Overview
            </h1>
          </div>
        </div>

        {loading && (
          <DashboardLoader
            title="Loading Dashboard..."
            message="Loading employee information..."
          />
        )}

        {!loading && error && (
          <LoadStateMessage
            variant="error"
            title="Couldn't load the dashboard"
            detail={error}
          />
        )}

        {!loading && !error && (
          <>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon blue">
                  <Users size={30} />
                </div>
                <div>
                  <span>Total Employees</span>
                  <h2>{statistics.totalEmployees}</h2>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon green">
                  <UserCheck size={30} />
                </div>
                <div>
                  <span>Official Employees</span>
                  <h2>{statistics.officialCount}</h2>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon orange">
                  <Briefcase size={30} />
                </div>
                <div>
                  <span>Contract Employees</span>
                  <h2>{statistics.contractCount}</h2>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon orange">
                  <Briefcase size={30} />
                </div>
                <div>
                  <span>Vacant Positions</span>
                  <h2>{statistics.vacantPlantilla}</h2>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon purple">
                  <TrendingUp size={30} />
                </div>
                <div>
                  <span>Promotions This Year</span>
                  <h2>{statistics.promotions}</h2>
</div>
              </div>
            </div>

            <div className="dashboard-grid">
              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Employee Status</h3>
                  <span>Distribution</span>
                </div>
                <div className="chart-container">
                  <Doughnut
                    data={employeeStatusChart}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { display: false },
                        tooltip: {
                          enabled: true,
                          backgroundColor: "#1f2937",
                          titleColor: "#ffffff",
                          bodyColor: "#ffffff",
                          padding: 12,
                          cornerRadius: 8,
                          titleFont: { family: "Arial", size: 13, weight: "bold" },
                          bodyFont: { family: "Arial", size: 12 },
                          callbacks: {
                            label: (context) => {
                              const value = context.raw;
                              const total = context.dataset.data.reduce((a, b) => a + b, 0);
                              const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                              return `${context.label}: ${value} (${percentage}%)`;
                            },
                          },
                        },
                      },
                    }}
                  />
                </div>
                <div className="chart-details">
                  <div className="chart-total">
                    <span className="total-label">Total Employees</span>
                    <span className="total-value">{employeeStatus.reduce((sum, item) => sum + item.count, 0)}</span>
                  </div>
                  <div className="chart-breakdown">
                    {employeeStatus.map((item) => (
                      <div key={item.label} className="breakdown-item" style={{ "--item-color": getStatusColor(item.label) }}>
                        <span className="breakdown-dot" />
                        <span className="breakdown-label">{item.label}</span>
                        <span className="breakdown-value">{item.count} ({(item.count / employeeStatus.reduce((s, i) => s + i.count, 0) * 100).toFixed(1)}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Recent Promotions</h3>
                  <span>Latest Updates</span>
                </div>
                <div className="list-group">
                  {recentPromotions.length > 0 ? (
                    recentPromotions.map((employee) => (
                      <div className="list-item" key={employee.id}>
                        <span className="list-avatar list-avatar-promotion">
                          {getInitials(employee.name)}
                        </span>
                        <div>
                          <h4>{employee.name}</h4>
                          <p>{employee.position}</p>
                        </div>
                        <span className="list-item-date">{employee.date}</span>
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      icon={TrendingUp}
                      title="No recent promotions."
                      compact
                    />
                  )}
                </div>
              </div>

              <div className="dashboard-card birthday-card">
                <div className="card-header">
                  <h3>Upcoming Birthdays</h3>
                  <div className="birthday-header-actions">
                    <FilterDropdown
                      label="Places of Assignment"
                      value={placeFilter}
                      onChange={setPlaceFilter}
                      options={placeFilterOptions}
                    />
                  </div>
                </div>
                <BirthdayCalendar birthdays={filteredBirthdays} />
              </div>

              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Employees by Place of Assignment</h3>
                  <span>Current Workforce</span>
                </div>
                <div className="chart-container">
                  <Bar
                    data={placeOfAssignmentChart}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { display: false } },
                      scales: {
                        x: { ticks: { font: { family: "Arial" } } },
                        y: {
                          beginAtZero: true,
                          ticks: { font: { family: "Arial" } },
                        },
                      },
                    }}
                  />
                </div>
                <div className="chart-details">
                  <div className="chart-total">
                    <span className="total-label">Total Employees</span>
                    <span className="total-value">{placesOfAssignment.reduce((sum, item) => sum + item.count, 0)}</span>
                  </div>
                  <div className="chart-breakdown">
                    {placesOfAssignment.map((item) => (
                      <div key={item.label} className="breakdown-item" style={{ "--item-color": "#2563eb" }}>
                        <span className="breakdown-dot" />
                        <span className="breakdown-label">{item.label}</span>
                        <span className="breakdown-value">{item.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="dashboard-card">
                <div className="card-header">
                  <h3>Male vs Female</h3>
                  <span>Employee Population</span>
                </div>
                <div className="chart-container gender-chart-container">
                  <Doughnut
                    data={genderChart}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { display: false },
                        tooltip: {
                          enabled: true,
                          backgroundColor: "#1f2937",
                          titleColor: "#ffffff",
                          bodyColor: "#ffffff",
                          padding: 12,
                          cornerRadius: 8,
                          titleFont: { family: "Arial", size: 13, weight: "bold" },
                          bodyFont: { family: "Arial", size: 12 },
                          callbacks: {
                            label: (context) => {
                              const value = context.raw;
                              const total = context.dataset.data.reduce((a, b) => a + b, 0);
                              const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                              return `${context.label}: ${value} (${percentage}%)`;
                            },
                          },
                        },
                      },
                    }}
                  />
                </div>
                <div className="chart-details">
                  <div className="chart-total">
                    <span className="total-label">Total Employees</span>
                    <span className="total-value">{gender.reduce((sum, item) => sum + item.count, 0)}</span>
                  </div>
                  <div className="chart-breakdown">
                    {gender.map((item) => (
                      <div key={item.label} className="breakdown-item" style={{ "--item-color": getGenderColor(item.label) }}>
                        <span className="breakdown-dot" />
                        <span className="breakdown-label">{item.label}</span>
                        <span className="breakdown-value">{item.count} ({(item.count / gender.reduce((s, i) => s + i.count, 0) * 100).toFixed(1)}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
