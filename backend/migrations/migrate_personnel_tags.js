const { pool } = require('../config/db');

// Migration: personnel tags — shared tags for Plantilla Employee and COS/JO records.
//
// Why: HR staff track manual follow-ups on personnel records. A shared tag list
// (`tags`) plus one link row per personnel record and tag (`personnel_tags`)
// lets users create named, colored tags and apply many tags to a record.
// Tags stay attached through archive/trash (soft states) and are removed only
// when the tag is deleted or the personnel row is physically purged.
//
// Idempotent: CREATE TABLE IF NOT EXISTS. No data backfill.

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: personnel tags (tags, personnel_tags)...');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS tags (
        tag_id INT NOT NULL AUTO_INCREMENT,
        name VARCHAR(30) NOT NULL,
        color CHAR(7) NOT NULL DEFAULT '#3B82F6',
        created_by INT NULL DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (tag_id),
        UNIQUE KEY uq_tags_name (name),
        KEY idx_tags_created_by (created_by),
        CONSTRAINT fk_tags_created_by FOREIGN KEY (created_by)
          REFERENCES users (id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('Table tags ready.');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS personnel_tags (
        personnel_id INT NOT NULL,
        tag_id INT NOT NULL,
        assigned_by INT NULL DEFAULT NULL,
        assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (personnel_id, tag_id),
        KEY idx_personnel_tags_tag (tag_id),
        KEY idx_personnel_tags_assigned_by (assigned_by),
        CONSTRAINT fk_personnel_tags_personnel FOREIGN KEY (personnel_id)
          REFERENCES personnel (personnel_id) ON DELETE CASCADE,
        CONSTRAINT fk_personnel_tags_tag FOREIGN KEY (tag_id)
          REFERENCES tags (tag_id) ON DELETE CASCADE,
        CONSTRAINT fk_personnel_tags_user FOREIGN KEY (assigned_by)
          REFERENCES users (id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('Table personnel_tags ready.');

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
