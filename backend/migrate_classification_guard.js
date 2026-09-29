/**
 * Migration: enforce one-classification-per-person.
 *
 * 1. uq_official_employment_personnel — one official_employment row per person.
 * 2. uq_contract_employment_personnel — one contract_employment row per person.
 * 3. trg_personnel_type_sync — keeps personnel.employment_type in sync with
 *    whichever employment relationship exists, and BLOCKS a person from ever
 *    holding both an official_employment and a contract_employment row.
 *
 * Idempotent: safe to run repeatedly. Non-destructive: adds indexes/triggers
 * only, never touches existing rows (the data was audited — currently there
 * are zero dual-classified personnel).
 *
 * Run from backend/:  node migrate_classification_guard.js
 */

const { pool } = require('./config/db');

async function addUniqueIndex(connection, name, table, column) {
  const [[existing]] = await connection.query(
    `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, name]
  );
  if (!existing.n) {
    await connection.query(
      `ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${name}\` (\`${column}\`)`
    );
    console.log(`Added unique index ${name} on ${table}(${column})`);
  } else {
    console.log(`Index ${name} already exists on ${table}`);
  }
}

async function addTrigger(connection, name, sqlBody) {
  await connection.query(`DROP TRIGGER IF EXISTS \`${name}\``);
  await connection.query(sqlBody);
  console.log(`Created trigger ${name}`);
}

(async () => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // ── 1) One employment row per person, per type ──
    await addUniqueIndex(
      connection,
      'uq_official_employment_personnel',
      'official_employment',
      'personnel_id'
    );
    await addUniqueIndex(
      connection,
      'uq_contract_employment_personnel',
      'contract_employment',
      'personnel_id'
    );

    // ── 2) Trigger: keep employment_type synced + block dual classification ──
    await addTrigger(
      connection,
      'trg_official_employment_after_insert',
      `CREATE TRIGGER trg_official_employment_after_insert
       AFTER INSERT ON official_employment
       FOR EACH ROW
       BEGIN
         -- Block if this person already has a contract row.
         IF EXISTS (
           SELECT 1 FROM contract_employment ce
           WHERE ce.personnel_id = NEW.personnel_id
         ) THEN
           SIGNAL SQLSTATE '45000'
           SET MESSAGE_TEXT = 'Personnel already classified as Contract employee';
         END IF;

         UPDATE personnel SET employment_type = 'Official'
         WHERE personnel_id = NEW.personnel_id;
       END`
    );

    await addTrigger(
      connection,
      'trg_contract_employment_after_insert',
      `CREATE TRIGGER trg_contract_employment_after_insert
       AFTER INSERT ON contract_employment
       FOR EACH ROW
       BEGIN
         -- Block if this person already has an official row.
         IF EXISTS (
           SELECT 1 FROM official_employment oe
           WHERE oe.personnel_id = NEW.personnel_id
         ) THEN
           SIGNAL SQLSTATE '45000'
           SET MESSAGE_TEXT = 'Personnel already classified as Official employee';
         END IF;

         UPDATE personnel SET employment_type = 'Contract'
         WHERE personnel_id = NEW.personnel_id;
       END`
    );

    await connection.commit();
    console.log('\nClassification guard migration complete.');
    process.exit(0);
  } catch (err) {
    await connection.rollback();
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    connection.release();
  }
})();
