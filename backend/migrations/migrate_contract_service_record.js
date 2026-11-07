const { pool } = require('../config/db');

// Migration: contract_service_record — one row per contract period.
//
// Why: contract renewals used to rewrite the single contract_information row
// via contract_employment, so every renewal overwrote the previous period's
// date_hired / date_of_separation and the Contract History could only ever
// show the latest term. This migration creates the append-only history table
// the renewal handler now inserts into instead of updating the parent.
//
// Backfill: one row per existing contract, copied from contract_information
// (currently holding each contract's latest known dates — earlier periods
// were already overwritten and cannot be recovered).
//
// Idempotent: CREATE TABLE IF NOT EXISTS, and the backfill only inserts for
// bridge rows that have no service record yet.

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: contract_service_record...');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS contract_service_record (
        contract_service_record_id INT NOT NULL AUTO_INCREMENT,
        contract_employment_id INT NOT NULL,
        date_from DATE NULL DEFAULT NULL,
        date_to DATE NULL DEFAULT NULL,
        separation_cause VARCHAR(255) NULL DEFAULT NULL,
        contract_employment_type_id INT NULL DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (contract_service_record_id),
        KEY idx_contract_service_record_employment (contract_employment_id),
        KEY contract_employment_type_id (contract_employment_type_id),
        CONSTRAINT fk_csr_contract_employment FOREIGN KEY (contract_employment_id)
          REFERENCES contract_employment (contract_employment_id) ON DELETE CASCADE,
        CONSTRAINT fk_csr_type FOREIGN KEY (contract_employment_type_id)
          REFERENCES contract_employment_types (contract_employment_type_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('Table contract_service_record ready.');

    const [result] = await conn.query(
      `INSERT INTO contract_service_record
         (contract_employment_id, date_from, date_to, separation_cause, contract_employment_type_id)
        SELECT ce.contract_employment_id, cinf.date_hired, cinf.date_of_separation,
               'Original Contract', ce.contract_employment_type_id
       FROM contract_employment ce
       JOIN contract_information cinf ON cinf.contract_information_id = ce.contract_information_id
       WHERE NOT EXISTS (
         SELECT 1 FROM contract_service_record existing
         WHERE existing.contract_employment_id = ce.contract_employment_id
       )`
    );
    console.log(`Backfilled ${result.affectedRows} contract service record(s).`);

    await conn.query(
      `UPDATE contract_service_record first_record
       JOIN (
         SELECT contract_employment_id, MIN(contract_service_record_id) AS first_id
         FROM contract_service_record
         GROUP BY contract_employment_id
       ) first_ids ON first_ids.first_id = first_record.contract_service_record_id
       SET first_record.separation_cause = 'Original Contract'
       WHERE first_record.separation_cause IS NULL OR TRIM(first_record.separation_cause) = ''`
    );
    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
