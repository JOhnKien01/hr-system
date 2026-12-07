import "../../styles/components/DashboardLoader.css";
import "../../styles/components/OrganizationalUnitDashboard.css";

const LOADER_TABS = [
  { key: "organizational", label: "Organizational Overview" },
  { key: "analytics", label: "Employee Analytics" },
  { key: "birthdays", label: "Birthdays" },
  { key: "retirement", label: "Retirement Monitoring" },
];

const LOADER_STAT_CARDS = [
  { accent: "blue", label: "Total Official Employees" },
  { accent: "green", label: "Plantilla Employees" },
  { accent: "orange", label: "Contract of Service/Job Order Employees" },
  { accent: "amber", label: "Vacant Plantilla Positions" },
  { accent: "purple", label: "Promotions This Year" },
];

export default function OverviewLoader ({ title, message }) {
  return (
    <div className="loader">

      {/* ==========================================
          STAT CARDS SKELETON
      ========================================== */}

      <div className="loader-stats-grid">

        {LOADER_STAT_CARDS.map(({ accent, label }) => (
          <div
            className={`loader-stat-card loader-stat-card--${accent}`}
            key={label}
          >
            <div className="loader-skeleton loader-stat-icon" aria-hidden="true"></div>

            <div className="loader-stat-content">
              <div className="loader-skeleton loader-stat-label" aria-hidden="true"></div>
              <div className="loader-skeleton loader-stat-number" aria-hidden="true"></div>
            </div>
          </div>
        ))}

      </div>


      {/* ==========================================
          DASHBOARD TABS SKELETON
      ========================================== */}

      <div className="loader-tabs">
        {LOADER_TABS.map((tab, index) => (
          <div
            key={tab.key}
            className={`loader-tab${index === 0 ? " loader-tab--active" : ""}`}
          >
            <span className="loader-skeleton loader-tab-icon" aria-hidden="true"></span>
            <span className="loader-skeleton loader-tab-label" aria-hidden="true"></span>
          </div>
        ))}
      </div>


      {/* ==========================================
          ORGANIZATIONAL OVERVIEW SKELETON
      ========================================== */}

      <div className="dashboard-body">
        <section
          className="dashboard-tabpanel dashboard-tabpanel--fit"
          id="dashboard-panel-organizational"
          role="tabpanel"
          aria-labelledby="dashboard-tab-organizational"
        >
          <div className="ou-module">
            <div className="ou-module-card">

              <aside className="ou-sidebar" aria-label="Organizational units">
                <div className="ou-sidebar-head">
                  <h3>Organizational Units</h3>

                  <div className="ou-sidebar-search">
                    <div className="loader-skeleton" />
                  </div>
                </div>

                <div className="ou-unit-list">
                  {[1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className={`ou-unit-item${row === 1 ? " ou-unit-item--active" : ""}`}
                    >
                      <span className="ou-unit-icon" aria-hidden="true">
                        <div className="loader-skeleton" />
                      </span>

                      <span className="ou-unit-copy">
                        <span className="ou-unit-code">
                          <div className="loader-skeleton" />
                        </span>

                        <span className="ou-unit-name">
                          <div className="loader-skeleton" />
                        </span>
                      </span>

                      <span className="ou-unit-badge">
                        <div className="loader-skeleton" />
                      </span>
                    </div>
                  ))}
                </div>
              </aside>

              <div className="ou-main">
                <div className="loader-status">
                  <span
                    className="loader-spinner"
                    aria-hidden="true"
                  ></span>

                  {title && (
                    <h3 className="loader-status-title">{title}</h3>
                  )}

                  {message && (
                    <p className="loader-status-message">{message}</p>
                  )}
                </div>

                <div className="organizational-overview-header">
                  <header className="ou-header">
                    <span className="ou-header-icon" aria-hidden="true">
                      <div className="loader-skeleton" />
                    </span>

                    <div className="ou-header-copy">
                      <span className="ou-header-label">
                        <div className="loader-skeleton" />
                      </span>

                      <div className="ou-header-id">
                        <span className="ou-header-code">
                          <div className="loader-skeleton" />
                        </span>

                        <span className="ou-header-divider" aria-hidden="true" />

                        <span className="ou-header-name">
                          <div className="loader-skeleton" />
                        </span>
                      </div>
                    </div>
                  </header>

                  <div className="ou-stats">
                    {[1, 2, 3].map((stat) => (
                      <div
                        key={stat}
                        className={`ou-stat ou-stat--${stat === 1 ? "total" : stat === 2 ? "occupied" : "vacant"}`}
                      >
                        <span className="ou-stat-icon" aria-hidden="true">
                          <div className="loader-skeleton" />
                        </span>

                        <span className="ou-stat-copy">
                          <span className="ou-stat-label">
                            <div className="loader-skeleton" />
                          </span>

                          <span className="ou-stat-value">
                            <div className="loader-skeleton" />
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="ou-analysis">
                  <div className="ou-panel">
                    <div className="ou-panel-head">
                      <h4>
                        <div className="loader-skeleton" />
                      </h4>
                    </div>

                    <div className="ou-breakdown-scroll">
                      <table className="ou-breakdown">
                        <thead>
                          <tr>
                            <th scope="col">
                              <div className="loader-skeleton" />
                            </th>
                            <th scope="col">
                              <div className="loader-skeleton" />
                            </th>
                            <th scope="col">
                              <div className="loader-skeleton" />
                            </th>
                            <th scope="col">
                              <div className="loader-skeleton" />
                            </th>
                            <th scope="col">
                              <div className="loader-skeleton" />
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {[1, 2, 3, 4].map((row) => (
                            <tr key={row}>
                              <td>
                                <div className="loader-skeleton" />
                              </td>
                              <td>
                                <div className="loader-skeleton" />
                              </td>
                              <td>
                                <div className="loader-skeleton" />
                              </td>
                              <td>
                                <div className="loader-skeleton" />
                              </td>
                              <td>
                                <div className="loader-skeleton" />
                              </td>
                            </tr>
                          ))}

                          <tr className="ou-total">
                            <td colSpan={5}>
                              <div className="loader-skeleton" />
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="ou-panel">
                    <div className="ou-panel-head">
                      <h4>
                        <div className="loader-skeleton" />
                      </h4>
                    </div>

                    <div className="ou-distribution-body">
                      <div className="ou-donut-wrap">
                        <div className="loader-skeleton" />

                        <div className="ou-donut-center" aria-hidden="true">
                          <strong>
                            <div className="loader-skeleton" />
                          </strong>

                          <span>
                            <div className="loader-skeleton" />
                          </span>
                        </div>
                      </div>

                      <ul className="ou-legend">
                        {[1, 2, 3].map((item) => (
                          <li key={item} className="ou-legend-item">
                            <span className="ou-legend-dot" aria-hidden="true" />

                            <span className="ou-legend-label">
                              <div className="loader-skeleton" />
                            </span>

                            <span className="ou-legend-value">
                              <div className="loader-skeleton" />
                            </span>

                            <span className="ou-legend-pct">
                              <div className="loader-skeleton" />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <section className="ou-table-panel">
                  <div className="ou-table-toolbar">
                    <div className="ou-table-heading">
                      <h4>
                        <div className="loader-skeleton" />
                      </h4>

                      <span className="ou-table-count">
                        <div className="loader-skeleton" />
                      </span>
                    </div>

                    <div className="ou-table-controls">
                      <div className="ou-search">
                        <div className="loader-skeleton" />
                      </div>

                      <div className="loader-skeleton" />

                      <div className="loader-skeleton" />

                      <div className="ou-reset">
                        <div className="loader-skeleton" />
                      </div>
                    </div>
                  </div>

                  <div className="ou-table-scroll">
                    <table className="ou-table">
                      <thead>
                        <tr>
                          <th className="ou-col-index">
                            <div className="loader-skeleton" />
                          </th>
                          <th className="ou-col-personnel">
                            <div className="loader-skeleton" />
                          </th>
                          <th className="ou-col-number">
                            <div className="loader-skeleton" />
                          </th>
                          <th className="ou-col-title">
                            <div className="loader-skeleton" />
                          </th>
                          <th className="ou-col-level">
                            <div className="loader-skeleton" />
                          </th>
                          <th className="ou-col-status">
                            <div className="loader-skeleton" />
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {[1, 2, 3].map((row) => (
                          <tr key={row}>
                            <td className="ou-col-index">
                              <div className="loader-skeleton" />
                            </td>
                            <td className="ou-employee-name">
                              <div className="loader-skeleton" />
                            </td>
                            <td className="ou-item-number">
                              <div className="loader-skeleton" />
                            </td>
                            <td className="ou-position-title ou-col-title">
                              <div className="loader-skeleton" />
                            </td>
                            <td>
                              <div className="loader-skeleton" />
                            </td>
                            <td>
                              <div className="loader-skeleton" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>
      </div>

    </div>
  );
}
