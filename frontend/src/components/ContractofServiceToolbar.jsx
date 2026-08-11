import "../styles/pages/ContractOfService.css";

export default function ContractofServiceToolbar({
  search,
  setSearch,
  status,
  setStatus,
  sex,
  setSex,
  statusOptions = [],
  sexOptions = [],
}) {
  return (
    <div className="contract-service-toolbar">

      {/* ==========================================
          SEARCH
      ========================================== */}

      <div className="contract-service-search">
        <input
          type="text"
          className="contract-service-search-input"
          placeholder="Search by name or contract number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>


      {/* ==========================================
          SEX FILTER
      ========================================== */}

      <div className="contract-service-filter">
        <select
          value={sex}
          onChange={(e) => setSex(e.target.value)}
          className="contract-service-filter-select"
        >
          <option value="">Sex</option>
          {sexOptions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>


      {/* ==========================================
          STATUS FILTER
      ========================================== */}

      <div className="contract-service-filter">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="contract-service-filter-select"
        >
          <option value="">Status</option>
          {statusOptions.map((item) => (
            <option
              key={item.employment_status_name}
              value={item.employment_status_name}
            >
              {item.employment_status_name}
            </option>
          ))}
        </select>
      </div>

    </div>
  );
}