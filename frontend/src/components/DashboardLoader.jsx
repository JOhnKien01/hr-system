import "../styles/components/DashboardLoader.css";

export default function DashboardLoader({
  title = "Loading...",
  message = "Please wait while the information is loading.",
}) {
  return (
    <div className="loader">

      {/* ==========================================
          HEADER SKELETON
      ========================================== */}

 <div className="loader-header">
  <div className="loader-skeleton loader-title">  { title}</div>
  <div className="loader-skeleton loader-message"> {message}</div>
</div>

      {/* ==========================================
          STAT CARDS SKELETON
      ========================================== */}

      <div className="loader-stats-grid">

        {[1, 2, 3, 4].map((item) => (
          <div
            className="loader-stat-card"
            key={item}
          >
            <div className="loader-skeleton loader-stat-icon"></div>

            <div className="loader-stat-content">
              <div className="loader-skeleton loader-stat-label"></div>

              <div className="loader-skeleton loader-stat-number"></div>
            </div>
          </div>
        ))}

      </div>


      {/* ==========================================
          CHART SKELETONS
      ========================================== */}

      <div className="loader-chart-grid">

        {[1, 2].map((item) => (
          <div
            className="loader-card"
            key={item}
          >

            <div className="loader-card-header">
              <div className="loader-skeleton loader-card-title"></div>

              <div className="loader-skeleton loader-card-subtitle"></div>
            </div>

            <div className="loader-chart">
              <div className="loader-skeleton loader-chart-shape"></div>
            </div>

          </div>
        ))}

      </div>


      {/* ==========================================
          BOTTOM SECTION
      ========================================== */}

      <div className="loader-bottom-grid">

        {/* Gender Chart */}

        <div className="loader-card">

          <div className="loader-card-header">
            <div className="loader-skeleton loader-card-title"></div>

            <div className="loader-skeleton loader-card-subtitle"></div>
          </div>

          <div className="loader-doughnut">
            <div className="loader-doughnut-inner"></div>
          </div>

        </div>


        {/* Upcoming Birthdays */}

        <div className="loader-card">

          <div className="loader-card-header">
            <div className="loader-skeleton loader-card-title"></div>

            <div className="loader-skeleton loader-card-subtitle"></div>
          </div>

          <div className="loader-list">

            {[1, 2, 3, 4].map((item) => (
              <div
                className="loader-list-item"
                key={item}
              >

                <div className="loader-list-info">

                  <div className="loader-skeleton loader-list-name"></div>

                  <div className="loader-skeleton loader-list-position"></div>

                </div>

                <div className="loader-skeleton loader-list-date"></div>

              </div>
            ))}

          </div>

        </div>


        {/* Recent Promotions */}

        <div className="loader-card">

          <div className="loader-card-header">
            <div className="loader-skeleton loader-card-title"></div>

            <div className="loader-skeleton loader-card-subtitle"></div>
          </div>

          <div className="loader-list">

            {[1, 2, 3, 4].map((item) => (
              <div
                className="loader-list-item"
                key={item}
              >

                <div className="loader-list-info">

                  <div className="loader-skeleton loader-list-name"></div>

                  <div className="loader-skeleton loader-list-position"></div>

                </div>

                <div className="loader-skeleton loader-list-date"></div>

              </div>
            ))}

          </div>

        </div>

      </div>

    </div>
  );
}