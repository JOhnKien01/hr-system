const { pool } = require('../config/db');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: organizational units...');

    if (!(await tableExists(conn, 'organizational_units'))) {
      await conn.query(`
        CREATE TABLE organizational_units (
          id INT AUTO_INCREMENT PRIMARY KEY,
          unit_code VARCHAR(50) NOT NULL,
          unit_name VARCHAR(255) NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uq_org_unit_code (unit_code)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Created table: organizational_units');
    } else {
      console.log('Table organizational_units already exists');
    }

    if (!(await columnExists(conn, 'plantilla_information', 'organizational_unit_id'))) {
      await conn.query(`
        ALTER TABLE plantilla_information
        ADD COLUMN organizational_unit_id INT NULL,
        ADD CONSTRAINT fk_plantilla_org_unit
          FOREIGN KEY (organizational_unit_id) REFERENCES organizational_units(id) ON DELETE SET NULL
      `);
      console.log('Added column organizational_unit_id to plantilla_information');
    } else {
      console.log('Column organizational_unit_id already exists');
    }

    console.log('Migration completed successfully.');
  } catch (err) {
    console.error('Migration failed:', err);
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate();
