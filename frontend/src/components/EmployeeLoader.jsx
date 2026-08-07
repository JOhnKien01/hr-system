import "../styles/components/EmployeeLoader.css";

export default function EmployeeLoader() {
  return (
    <div className="employee-loader">

      {/* ==========================================
          PAGE HEADER SKELETON
      ========================================== */}

      <div className="employee-loader-header">

        <div className="employee-loader-title-group">

          <div className="loader-skeleton employee-loader-title"></div>

          <div className="loader-skeleton employee-loader-count"></div>

        </div>

      </div>


      {/* ==========================================
          TOOLBAR SKELETON
      ========================================== */}

      <div className="employee-loader-toolbar">

        {/* Search */}

        <div className="loader-skeleton employee-loader-search"></div>


        {/* Filters */}

        <div className="loader-skeleton employee-loader-filter"></div>

        <div className="loader-skeleton employee-loader-filter"></div>

        <div className="loader-skeleton employee-loader-filter"></div>

        <div className="loader-skeleton employee-loader-filter"></div>


        {/* Add Employee Button */}

        <div className="loader-skeleton employee-loader-button"></div>

      </div>


      {/* ==========================================
          TABLE SKELETON
      ========================================== */}

      <div className="employee-loader-table-container">

        <div className="employee-loader-table-wrapper">

          <table className="employee-loader-table">

            {/* ==================================
                TABLE HEADER
            ================================== */}

            <thead>

              <tr>

                <th>
                  <div className="loader-skeleton employee-loader-th"></div>
                </th>

                <th>
                  <div className="loader-skeleton employee-loader-th"></div>
                </th>

                <th>
                  <div className="loader-skeleton employee-loader-th employee-loader-th-wide"></div>
                </th>

                <th>
                  <div className="loader-skeleton employee-loader-th"></div>
                </th>

                <th>
                  <div className="loader-skeleton employee-loader-th"></div>
                </th>

                <th>
                  <div className="loader-skeleton employee-loader-th"></div>
                </th>

                <th className="employee-loader-action-header">
                  <div className="loader-skeleton employee-loader-th-small"></div>
                </th>

              </tr>

            </thead>


            {/* ==================================
                TABLE BODY
            ================================== */}

            <tbody>

              {Array.from({ length: 8 }).map((_, index) => (

                <tr key={index}>

                  {/* Item Number */}

                  <td>
                    <div className="loader-skeleton employee-loader-cell employee-loader-cell-small"></div>
                  </td>


                  {/* Position */}

                  <td>
                    <div className="loader-skeleton employee-loader-cell employee-loader-cell-medium"></div>
                  </td>


                  {/* Name */}

                  <td>
                    <div className="employee-loader-name-group">

                      <div className="loader-skeleton employee-loader-avatar"></div>

                      <div className="loader-skeleton employee-loader-cell employee-loader-cell-name"></div>

                    </div>
                  </td>


                  {/* SG */}

                  <td>
                    <div className="loader-skeleton employee-loader-cell employee-loader-cell-small"></div>
                  </td>


                  {/* Status */}

                  <td>
                    <div className="loader-skeleton employee-loader-status"></div>
                  </td>


                  {/* Operating Unit */}

                  <td>
                    <div className="loader-skeleton employee-loader-cell employee-loader-cell-medium"></div>
                  </td>


                  {/* Action */}

                  <td className="employee-loader-action-cell">

                    <div className="loader-skeleton employee-loader-action"></div>

                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      </div>

    </div>
  );
}