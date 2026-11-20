// Idempotent migration: manually maintained previous position holders.
//
// These rows are NOT employees. They belong to a plantilla item but must not
// require a personnel record, so there is deliberately no personnel FK. A
// soft-delete timestamp keeps removed entries recoverable and matches the
// module's append-only/soft-delete conventions.
//
// Run from backend/: node migrations/migrate_position_history_manual.js

const pool = require('../config/db').pool;

async function columnType(connection, table, column) {
  const [rows] = await connection.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0]?.COLUMN_TYPE || 'INT';
}

async function tableExists(connection, table) {
  const [rows] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows.length > 0;
}

async function migrate() {
  const connection = await pool.getConnection();
  try {
    if (await tableExists(connection, 'position_history_manual')) {
      console.log('position_history_manual already exists — nothing to do.');
      return;
    }

    // The plantilla table predates this repo; read its real id type instead
    // of assuming INT so the FK definition cannot drift from the live schema.
    const plantillaIdType = await columnType(
      connection,
      'plantilla_information',
      'plantilla_id'
    );

    await connection.query(
      `CREATE TABLE position_history_manual (
        manual_holder_id INT NOT NULL AUTO_INCREMENT,
        plantilla_id ${plantillaIdType} NOT NULL,
        holder_name VARCHAR(200) NOT NULL,
        position_title VARCHAR(200) NULL DEFAULT NULL,
        plantilla_item_number VARCHAR(60) NULL DEFAULT NULL,
        position_id VARCHAR(60) NULL DEFAULT NULL,
        office_assignment VARCHAR(255) NULL DEFAULT NULL,
        appointment_period VARCHAR(100) NULL DEFAULT NULL,
        start_date DATE NULL DEFAULT NULL,
        end_date DATE NULL DEFAULT NULL,
        remarks TEXT NULL,
        created_by VARCHAR(150) NULL DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        deleted_at TIMESTAMP NULL DEFAULT NULL,
        PRIMARY KEY (manual_holder_id),
        KEY idx_position_history_manual_plantilla (plantilla_id, deleted_at),
        CONSTRAINT chk_position_history_manual_dates
          CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
        CONSTRAINT fk_position_history_manual_plantilla
          FOREIGN KEY (plantilla_id) REFERENCES plantilla_information (plantilla_id)
          ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );

    console.log('Created position_history_manual.');
  } finally {
    connection.release();
  }
}

migrate()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('position_history_manual migration failed:', error);
    process.exit(1);
  });
