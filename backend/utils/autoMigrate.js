const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { pool } = require('../config/db');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

async function ensureTrackingTable(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function tableExists(connection, name) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [name]
  );
  return rows[0].cnt > 0;
}

async function getApplied(connection) {
  const [rows] = await connection.query('SELECT filename FROM schema_migrations');
  return new Set(rows.map((r) => r.filename));
}

async function recordApplied(connection, filename) {
  await connection.query(
    'INSERT IGNORE INTO schema_migrations (filename) VALUES (?)',
    [filename]
  );
}

async function runMigrationFile(filename) {
  const filePath = path.join(MIGRATIONS_DIR, filename);
  execFileSync(process.execPath, [filePath], {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
    env: process.env,
  });
}

async function runPendingMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.log('[auto-migrate] migrations directory not found; skipping.');
    return;
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^migrate_.*\.js$/i.test(f))
    .sort();

  if (files.length === 0) {
    console.log('[auto-migrate] no migration files found; skipping.');
    return;
  }

  const connection = await pool.getConnection();
  try {
    await ensureTrackingTable(connection);
    const applied = await getApplied(connection);
    const freshDb = !(await tableExists(connection, 'users'));

    // First run on an existing (already-migrated) database: baseline all
    // current migrations as applied without executing them, so historical
    // migrations are not re-run (and their data backfills do not re-fire).
    if (applied.size === 0 && !freshDb) {
      console.log('[auto-migrate] existing database detected; baselining current migrations.');
      for (const file of files) {
        await recordApplied(connection, file);
      }
      console.log(`[auto-migrate] baselined ${files.length} migration(s).`);
      return;
    }

    // Fresh database: run every migration in order.
    if (applied.size === 0 && freshDb) {
      console.log('[auto-migrate] fresh database detected; running all migrations.');
    }

    let ran = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      console.log(`[auto-migrate] running ${file}...`);
      try {
        await runMigrationFile(file);
        await recordApplied(connection, file);
        ran += 1;
      } catch (err) {
        console.error(`[auto-migrate] ${file} failed:`, err?.message || err);
        throw err;
      }
    }
    if (ran > 0) {
      console.log(`[auto-migrate] applied ${ran} migration(s).`);
    } else {
      console.log('[auto-migrate] database is up to date.');
    }
  } finally {
    connection.release();
  }
}

module.exports = { runPendingMigrations };
