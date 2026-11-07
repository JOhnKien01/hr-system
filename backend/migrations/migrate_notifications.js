const { pool } = require('../config/db');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function indexExists(conn, table, index) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = ?`,
    [table, index]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: notifications and maintenance execution records...');

    // System notifications table
    if (!(await tableExists(conn, 'notifications'))) {
      await conn.query(`
        CREATE TABLE notifications (
          notification_id INT AUTO_INCREMENT PRIMARY KEY,
          type VARCHAR(50) NOT NULL,
          category VARCHAR(50) NOT NULL,
          title VARCHAR(255) NOT NULL,
          description TEXT NOT NULL,
          message TEXT,
          icon VARCHAR(50),
          related_personnel_id INT NULL,
          related_record_id VARCHAR(100) NULL,
          related_record_type VARCHAR(50) NULL,
          action_url VARCHAR(255) NULL,
          reason VARCHAR(255) NULL,
          is_read TINYINT(1) NOT NULL DEFAULT 0,
          read_at TIMESTAMP NULL,
          dedup_key VARCHAR(100) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_notifications_created (created_at),
          INDEX idx_notifications_read (is_read),
          INDEX idx_notifications_type (type),
          INDEX idx_notifications_personnel (related_personnel_id),
          UNIQUE KEY uq_notifications_dedup_key (dedup_key),
          CONSTRAINT fk_notifications_personnel FOREIGN KEY (related_personnel_id) REFERENCES personnel(personnel_id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Created table: notifications');
    } else {
      // Notification archive was removed — drop the flag if an earlier migration added it.
      const hasArchiveColumn = await columnExists(conn, 'notifications', 'is_archived');
      if (hasArchiveColumn) {
        await conn.query(`ALTER TABLE notifications DROP COLUMN is_archived`);
      }
      // Safety: per-(type,date) dedup key so a notification can only fire once
      // even under concurrent runs / restarts.
      const hasDedupKey = await columnExists(conn, 'notifications', 'dedup_key');
      if (!hasDedupKey) {
        await conn.query(`ALTER TABLE notifications ADD COLUMN dedup_key VARCHAR(100) NULL`);
      }
      const hasDedupIndex = await indexExists(conn, 'notifications', 'uq_notifications_dedup_key');
      if (!hasDedupIndex) {
        await conn.query(`ALTER TABLE notifications ADD UNIQUE KEY uq_notifications_dedup_key (dedup_key)`);
      }
      console.log('Table notifications already exists');
    }

    // HR maintenance execution records
    if (!(await tableExists(conn, 'hr_maintenance_executions'))) {
      await conn.query(`
        CREATE TABLE hr_maintenance_executions (
          execution_id VARCHAR(64) PRIMARY KEY,
          job_type VARCHAR(50) NOT NULL,
          status VARCHAR(20) NOT NULL,
          started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          completed_at TIMESTAMP NULL,
          affected_count INT NOT NULL DEFAULT 0,
          success_count INT NOT NULL DEFAULT 0,
          failed_count INT NOT NULL DEFAULT 0,
          summary JSON NULL,
          error_details TEXT NULL,
          triggered_by VARCHAR(100) DEFAULT 'system',
          INDEX idx_maintenance_job_type (job_type),
          INDEX idx_maintenance_started (started_at),
          INDEX idx_maintenance_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Created table: hr_maintenance_executions');
    } else {
      console.log('Table hr_maintenance_executions already exists');
    }

    // HR maintenance execution details (per operation)
    if (!(await tableExists(conn, 'hr_maintenance_execution_details'))) {
      await conn.query(`
        CREATE TABLE hr_maintenance_execution_details (
          detail_id INT AUTO_INCREMENT PRIMARY KEY,
          execution_id VARCHAR(64) NOT NULL,
          action_performed VARCHAR(100) NOT NULL,
          personnel_id INT NULL,
          related_record_id VARCHAR(100) NULL,
          related_record_type VARCHAR(50) NULL,
          reason VARCHAR(255) NULL,
          success TINYINT(1) NOT NULL DEFAULT 1,
          error_message TEXT NULL,
          executed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_maint_detail_exec (execution_id),
          INDEX idx_maint_detail_personnel (personnel_id),
          CONSTRAINT fk_maint_detail_exec FOREIGN KEY (execution_id) REFERENCES hr_maintenance_executions(execution_id) ON DELETE CASCADE,
          CONSTRAINT fk_maint_detail_personnel FOREIGN KEY (personnel_id) REFERENCES personnel(personnel_id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Created table: hr_maintenance_execution_details');
    } else {
      console.log('Table hr_maintenance_execution_details already exists');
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
