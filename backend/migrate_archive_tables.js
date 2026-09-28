const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: create archive tables for the Archive page
//
// The frontend currently keeps archive snapshots in localStorage
// (frontend/src/utils/archiveStore.js) under two archive types:
//   "employee" — snapshot of an official employee row (plus archived_at)
//   "contract" — snapshot of a Contract of Service row (plus archived_at)
//
// This migration prepares the database side of that flow WITHOUT wiring any
// code to it yet. Two tables are created:
//
//   employee_archive  — one row per archived official employee
//   contract_archive  — one row per archived Contract of Service worker
//
// Column choices are based on what the snapshots actually carry:
//   • Display columns used by the Archive page tables are stored as typed
//     columns so they can be searched/ordered in SQL.
//   • A JSON `snapshot` column keeps the ENTIRE original record so the
//     restore flow can rebuild the row exactly as it was, even for fields
//     not used by the archive tables themselves.
//
// UNIQUE(employee_id) mirrors the frontend behavior where re-archiving the
// same record replaces its snapshot instead of creating a duplicate.
//
// Idempotent: uses CREATE TABLE IF NOT EXISTS, so it is safe to re-run.
// ─────────────────────────────────────────────────────────────────────────────

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: creating archive tables...');

    // ── 1) Official employee archive ────────────────────────────────────────
    // Display columns mirror Archive.jsx's employee table:
    //   plantilla_item_no, position_title, full_name,
    //   operating_unit_name, place_name (+ Date Archived)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS employee_archive (
        archive_id          INT AUTO_INCREMENT PRIMARY KEY,
        employee_id         INT NOT NULL,
        first_name          VARCHAR(255) DEFAULT NULL,
        middle_name         VARCHAR(255) DEFAULT NULL,
        last_name           VARCHAR(255) DEFAULT NULL,
        full_name           VARCHAR(255) DEFAULT NULL,
        plantilla_item_no   VARCHAR(100) DEFAULT NULL,
        position_title      VARCHAR(255) DEFAULT NULL,
        operating_unit_name VARCHAR(255) DEFAULT NULL,
        place_name          VARCHAR(255) DEFAULT NULL,
        employment_status_name VARCHAR(255) DEFAULT NULL,
        snapshot            JSON DEFAULT NULL,
        archived_by         VARCHAR(150) DEFAULT NULL,
        archived_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_employee_archive_employee (employee_id),
        KEY idx_employee_archive_archived_at (archived_at),
        KEY idx_employee_archive_last_name (last_name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
    `);
    console.log('Table employee_archive created (or already exists).');

    // ── 2) Contract of Service archive ──────────────────────────────────────
    // Display columns mirror ContractofServiceTable's archive variant:
    //   full_name, employment_status_name, engagement_date,
    //   separation_date (+ Date Archived)
    // Snapshot fields from ContractofService.jsx are kept as typed columns.
    await conn.query(`
      CREATE TABLE IF NOT EXISTS contract_archive (
        archive_id          INT AUTO_INCREMENT PRIMARY KEY,
        employee_id         INT NOT NULL,
        first_name          VARCHAR(255) DEFAULT NULL,
        middle_name         VARCHAR(255) DEFAULT NULL,
        last_name           VARCHAR(255) DEFAULT NULL,
        full_name           VARCHAR(255) DEFAULT NULL,
        sex                 VARCHAR(20) DEFAULT NULL,
        civil_status        VARCHAR(50) DEFAULT NULL,
        date_of_birth       VARCHAR(100) DEFAULT NULL,
        place_of_birth      VARCHAR(255) DEFAULT NULL,
        tin_id              VARCHAR(50) DEFAULT NULL,
        email               VARCHAR(254) DEFAULT NULL,
        contact_number      VARCHAR(50) DEFAULT NULL,
        employment_status_name VARCHAR(255) DEFAULT NULL,
        engagement_date     VARCHAR(100) DEFAULT NULL,
        separation_date     VARCHAR(100) DEFAULT NULL,
        snapshot            JSON DEFAULT NULL,
        archived_by         VARCHAR(150) DEFAULT NULL,
        archived_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_contract_archive_employee (employee_id),
        KEY idx_contract_archive_archived_at (archived_at),
        KEY idx_contract_archive_last_name (last_name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
    `);
    console.log('Table contract_archive created (or already exists).');

    // ── 3) Verify ───────────────────────────────────────────────────────────
    const [tables] = await conn.query(
      `SELECT TABLE_NAME, TABLE_ROWS
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN ('employee_archive', 'contract_archive')
       ORDER BY TABLE_NAME`
    );
    console.log('\nVerification — archive tables now in the database:');
    for (const table of tables) {
      console.log(`  ${table.TABLE_NAME} (${table.TABLE_ROWS ?? 0} rows)`);
    }

    console.log('\nMigration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
