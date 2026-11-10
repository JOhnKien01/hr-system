const { pool } = require('../config/db');

// Migration: record the plantilla item an appointment occupied.
//
//   service_record.plantilla_id  NULL = unknown (historical rows kept as-is)
//
// Why: service_record stores the designation text and station, never the
// plantilla item. Position Title History can therefore only guess which item a
// past holder occupied, and two items sharing a title and station are
// indistinguishable. New appointment rows written by the app now carry the
// exact plantilla_id, so future history is exact.
//
// The column is additive and nullable on purpose:
//   - existing service records are NOT backfilled or rewritten (that would
//     invent item numbers the data cannot prove);
//   - the column also stays NULL for historical rows added through the
//     "Add Previous Service Record" form, which does not select an item.
//
// Idempotent: checks information_schema before each change.
// Run from backend/: node migrations/migrate_service_record_plantilla.js

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function indexExists(conn, table, indexName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  return rows[0].cnt > 0;
}

async function constraintExists(conn, table, constraintName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
    [table, constraintName]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: service record plantilla link...');

    if (await columnExists(conn, 'service_record', 'plantilla_id')) {
      console.log('Column service_record.plantilla_id already exists — skipped.');
    } else {
      await conn.query(
        'ALTER TABLE service_record ADD COLUMN plantilla_id INT NULL DEFAULT NULL'
      );
      console.log('Column service_record.plantilla_id added.');
    }

    if (await indexExists(conn, 'service_record', 'idx_service_record_plantilla')) {
      console.log('Index idx_service_record_plantilla already exists — skipped.');
    } else {
      await conn.query(
        'ALTER TABLE service_record ADD KEY idx_service_record_plantilla (plantilla_id)'
      );
      console.log('Index idx_service_record_plantilla added.');
    }

    if (await constraintExists(conn, 'service_record', 'fk_service_record_plantilla')) {
      console.log('Foreign key fk_service_record_plantilla already exists — skipped.');
    } else {
      await conn.query(
        `ALTER TABLE service_record
           ADD CONSTRAINT fk_service_record_plantilla
           FOREIGN KEY (plantilla_id) REFERENCES plantilla_information (plantilla_id)
           ON DELETE SET NULL`
      );
      console.log('Foreign key fk_service_record_plantilla added.');
    }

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
