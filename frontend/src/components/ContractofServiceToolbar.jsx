import "../styles/pages/ContractOfService.css";
import "../styles/components/ContractServiceToolbar.css";
import "../styles/components/EmployeeToolbar.css";
import DatePicker from "../components/DatePicker";
import FilterDropdown from "./FilterDropdown";
import { EXPIRATION_FILTER_OPTIONS } from "../utils/contractExpiration";

export default function ContractofServiceToolbar({
  search,
  setSearch,
  status,
  setStatus,
  sex,
  setSex,
  expiration,
  setExpiration,
  dateHiredFrom,
  setDateHiredFrom,
  dateHiredTo,
  setDateHiredTo,
  statusOptions = [],
  sexOptions = [],
}) {
  // The dropdown's own label for the selected expiration filter — the chip
  // and the trigger read the same option list the menu shows.
  const expirationLabel = EXPIRATION_FILTER_OPTIONS.find(
    (option) => option.value === expiration,
  )?.label;

  const activeFilters = [
    search && { key: "search", label: search, clear: () => setSearch("") },
    sex && { key: "sex", label: sex, clear: () => setSex("") },
    status && { key: "status", label: status, clear: () => setStatus("") },
    dateHiredFrom && {
      key: "dateHiredFrom",
      label: `Date Hired From: ${dateHiredFrom}`,
      clear: () => setDateHiredFrom(""),
    },
    dateHiredTo && {
      key: "dateHiredTo",
      label: `Date Hired To: ${dateHiredTo}`,
      clear: () => setDateHiredTo(""),
    },
    expiration && {
      key: "expiration",
      label: expirationLabel || expiration,
      clear: () => setExpiration(""),
    },
  ].filter(Boolean);

  const resetFilters = () => {
    setSearch("");
    setSex("");
    setStatus("");
    setExpiration("");
    setDateHiredFrom("");
    setDateHiredTo("");
  };

  return (
    <div className="contract-service-toolbar-wrapper">
      <div className="contract-service-toolbar">

      {/* ==========================================
          SEARCH
      ========================================== */}

      <div className="contract-service-search employees-search-wrap">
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

      <div className="contract-service-filter contract-service-sex-filter">
        <FilterDropdown
          label="Sex"
          value={sex}
          onChange={setSex}
          options={sexOptions.map((item) => ({ value: item, label: item }))}
        />
      </div>

      {/* ==========================================
          STATUS FILTER
      ========================================== */}

      <div className="contract-service-filter contract-service-status-filter">
        <FilterDropdown
          label="Employment Status"
          value={status}
          onChange={setStatus}
          options={statusOptions.map((item) => ({
            value: item.employment_status_name,
            label: item.employment_status_name,
          }))}
        />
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


      {/* ==========================================
          CONTRACT EXPIRATION FILTER — last on the right,
          after the Date Hired range.
      ========================================== */}

      <div className="contract-service-filter contract-service-expiration-filter">
        <FilterDropdown
          label="Expiration"
          allLabel="All Contracts"
          value={expiration}
          onChange={setExpiration}
          options={EXPIRATION_FILTER_OPTIONS}
        />
      </div>

        {activeFilters.length > 0 && (
          <button type="button" className="employees-clear-all" onClick={resetFilters}>
            Clear all ({activeFilters.length})
          </button>
        )}

      </div>

      {activeFilters.length > 0 && (
        <div className="employees-active-chips">
          {activeFilters.map((filter) => (
            <button type="button" key={filter.key} className="employees-chip" onClick={filter.clear}>
              {filter.label}
              <span className="employees-chip-x">×</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
