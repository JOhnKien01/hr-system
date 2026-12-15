// Migration: separate Leave Record signatory from the Service Record one.
//
// `export_settings` used to hold one signatory pair shared by the Service
// Record and the Leave Record exports. This adds `leave_record_signatory_name`
// and `leave_record_signatory_position` so each export has its own auto-fill.
// Existing rows copy the current Service Record pair into the new columns, so
// the Leave Record keeps printing what it printed before until an admin
// changes it in Settings → Auto Fill.
//
// Idempotent: columns are added only when missing in information_schema, and
// the copy runs only when the columns were just added.

const { pool } = require('../config/db');

const TABLE = 'export_settings';

async function columnExists(conn, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE, column]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: export_settings leave record signatory...');

    const hasName = await columnExists(conn, 'leave_record_signatory_name');
    const hasPosition = await columnExists(conn, 'leave_record_signatory_position');

    if (!hasName) {
      await conn.query(
        `ALTER TABLE ${TABLE}
           ADD COLUMN leave_record_signatory_name VARCHAR(255) NOT NULL
             DEFAULT 'AIRA TERRESSA V. BATAC' AFTER service_record_signatory_position`
      );
      console.log('Column leave_record_signatory_name added.');
    }
    if (!hasPosition) {
      await conn.query(
        `ALTER TABLE ${TABLE}
           ADD COLUMN leave_record_signatory_position VARCHAR(255) NOT NULL
             DEFAULT 'OIC Chief, Human Resource Management Section' AFTER leave_record_signatory_name`
      );
      console.log('Column leave_record_signatory_position added.');
    }

    if (!hasName || !hasPosition) {
      // Keep the existing shared pair as the Leave Record default.
      await conn.query(
        `UPDATE ${TABLE}
            SET leave_record_signatory_name = service_record_signatory_name,
                leave_record_signatory_position = service_record_signatory_position`
      );
      console.log('Existing Service Record pair copied to the Leave Record columns.');
    } else {
      console.log('Leave Record columns already exist - skipped.');
    }

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate();
