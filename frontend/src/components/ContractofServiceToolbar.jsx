import "../styles/pages/ContractOfService.css";
import "../styles/components/ContractServiceToolbar.css";
import DatePicker from "../components/DatePicker";
import { cleanDisplayLabel } from "../utils/display";

export default function ContractofServiceToolbar({
  search,
  setSearch,
  status,
  setStatus,
  sex,
  setSex,
  dateHiredFrom,
  setDateHiredFrom,
  dateHiredTo,
  setDateHiredTo,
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
          placeholder="Search by Name "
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
              {cleanDisplayLabel(item)}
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
          <option value="">Employment Status</option>
          {statusOptions.map((item) => (
            <option
              key={item.employment_status_name}
              value={item.employment_status_name}
            >
              {cleanDisplayLabel(item.employment_status_name)}
            </option>
          ))}
        </select>
      </div>


      {/* ==========================================
          DATE HIRED FROM
      ========================================== */}

      <div className="contract-service-filter contract-service-date-filter">
        <DatePicker
          type="date"
          className="contract-service-date-input"
          value={dateHiredFrom}
          onChange={(e) => setDateHiredFrom(e.target.value)}
          label="Date Hired From"
        />
      </div>


      {/* ==========================================
          DATE HIRED TO
      ========================================== */}

      <div className="contract-service-filter contract-service-date-filter">
        <DatePicker
          type="date"
          className="contract-service-date-input"
          value={dateHiredTo}
          onChange={(e) => setDateHiredTo(e.target.value)}
          label="Date Hired To"
        />
      </div>

    </div>
  );
}
