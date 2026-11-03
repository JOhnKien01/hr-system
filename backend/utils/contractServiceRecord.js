// Shared SQL fragment resolving each contract_employment bridge row's CURRENT
// contract period — the contract_service_record row with the highest id.
//
// contract_service_record is the source of truth for contract periods: every
// renewal appends a new row and closes the previous one (separation_cause =
// 'Renewed'), so the open/latest row is the current contract. The parent
// contract_information row is never rewritten by renewals — it stays as the
// original anchor the bridge points to.
//
// Usage:  FROM contract_employment ce ${LATEST_CSR_JOIN}
// Exposes columns aliased `cur.*` (contract_service_record_id, date_from,
// date_to, separation_cause, contract_employment_type_id). All NULL when a
// bridge row has no service record yet (pre-migration databases).
const LATEST_CSR_JOIN = `
  LEFT JOIN (
    SELECT csr.*
    FROM contract_service_record csr
    JOIN (
      SELECT contract_employment_id, MAX(contract_service_record_id) AS latest_id
      FROM contract_service_record
      GROUP BY contract_employment_id
    ) latest ON latest.latest_id = csr.contract_service_record_id
  ) cur ON cur.contract_employment_id = ce.contract_employment_id`;

module.exports = { LATEST_CSR_JOIN };
