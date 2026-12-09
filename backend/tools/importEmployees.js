/**
 * Bulk-import employees from Plantilla_data.xlsx into the HRIS database.
 *
 * Run it when you are ready:
 *   cd backend && node importEmployees.js
 *
 * Add --dry-run to run the whole import inside a transaction and roll it back
 * (nothing is saved) so you can preview the result first.
 *
 * The sheet columns used:
 *   Plantilla, Last name, First Name, Middle Name, Sex, Date of Birth, TIN,
 *   Eligibillity (or Eligibility), Employment Status
 *
 * Behaviour:
 *   - Rows with no employee name are vacant plantilla items and are skipped.
 *   - "OSEC-DOTrB-AG1-98-2017" is matched to the existing plantilla_information
 *     row with position_code AG1, item_number 98 and plantilla_year 2017.
 *   - Rows whose TIN already exists (in the DB or twice in the sheet), whose
 *     plantilla item already has an active official employee, or whose employee
 *     name + date of birth already exists are skipped with a reason.
 *   - Missing TIN, eligibility, middle name or date of birth are stored as NULL.
 *   - Every employee is inserted in one transaction: any error rolls back the
 *     entire import, so the database is never left half-imported.
 */
const fs = require('fs');
const path = require('path');

const XLSX = require('xlsx');
const { pool } = require('../config/db');

const FILE = path.join(__dirname, 'Plantilla_data.xlsx');
const DRY_RUN = process.argv.includes('--dry-run');

// ---------------------------------------------------------------- helpers

const norm = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Header lookup that ignores case, spaces and punctuation
// ("First Name" -> firstname, "Eligibillity" -> eligibillity).
function normalizeRow(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) out[norm(key)] = value;
  return out;
}

// The sheet stores TINs as numbers (written as 1.29687942E11 in the file), so
// convert through Number first; stripping non-digits from "1.29687942E11"
// would produce a wrong 11-digit value.
function normalizeTin(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const text = String(value).trim();
  const digits = /e/i.test(text) ? String(Math.round(Number(text))) : text.replace(/\D/g, '');
  return digits || null;
}

// Excel stores dates as days since 1899-12-30 (the sheet has raw serials).
function excelDate(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  if (typeof value === 'number' || /^\d+(\.\d+)?$/.test(String(value).trim())) {
    const ms = Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86400000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const parsed = new Date(String(value).trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

// "OSEC-DOTrB-AG1-98-2017" -> "AG1-98-2017". The office prefix is dropped so
// the sheet's "OSEC-DOTr-..." spelling still matches the stored item.
function plantillaKey(code) {
  const parts = String(code ?? '').trim().split('-').filter(Boolean);
  return parts.length >= 3 ? parts.slice(-3).join('-') : null;
}

function personKey(firstName, lastName, dateOfBirth) {
  if (!dateOfBirth) return null;
  return `${norm(firstName)}|${norm(lastName)}|${String(dateOfBirth).slice(0, 10)}`;
}

// ---------------------------------------------------------------- read sheet

if (!fs.existsSync(FILE)) {
  console.error(`File not found: ${FILE}`);
  process.exit(1);
}

const workbook = XLSX.readFile(FILE);
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });

const employees = [];
const skipped = [];

for (let i = 0; i < rawRows.length; i += 1) {
  const row = normalizeRow(rawRows[i]);
  const rowNumber = i + 2; // sheet row, header is row 1

  const plantilla = String(row.plantilla ?? '').trim();
  const firstName = String(row.firstname ?? '').trim();
  const lastName = String(row.lastname ?? '').trim();

  if (!plantilla && !firstName && !lastName) continue; // blank row
  if (!firstName && !lastName) {
    skipped.push({ row: rowNumber, reason: 'vacant position (no employee name)' });
    continue;
  }

  employees.push({
    row: rowNumber,
    plantilla,
    firstName,
    lastName,
    middleName: String(row.middlename ?? '').trim(),
    sex: String(row.sex ?? '').trim(),
    dateOfBirth: excelDate(row.dateofbirth),
    tin: normalizeTin(row.tin),
    eligibility: String(row.eligibillity ?? row.eligibility ?? '').trim() || null,
  });
}

// ---------------------------------------------------------------- import

async function main() {
  const connection = await pool.getConnection();

  try {
    // Existing plantilla items, their active occupants, and current employees.
    const [plantillaRows] = await connection.query(
      `SELECT pl.plantilla_id, pos.position_code, pl.item_number, pl.plantilla_year
       FROM plantilla_information pl
       JOIN positions pos ON pos.position_id = pl.position_id`
    );
    const plantillaByKey = new Map(
      plantillaRows.map((r) => [`${r.position_code}-${r.item_number}-${r.plantilla_year}`, r.plantilla_id])
    );

    const [occupants] = await connection.query(
      `SELECT oe.plantilla_id
       FROM official_employment oe
       JOIN personnel p ON p.personnel_id = oe.personnel_id
       WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL`
    );
    const occupiedPlantillas = new Set(occupants.map((r) => r.plantilla_id));

    const [existing] = await connection.query(
      `SELECT first_name, last_name, date_of_birth, tin_number
       FROM personnel
       WHERE deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL`
    );
    const existingTins = new Set(existing.map((r) => normalizeTin(r.tin_number)).filter(Boolean));
    const existingPeople = new Set(
      existing.map((r) => personKey(r.first_name, r.last_name, r.date_of_birth)).filter(Boolean)
    );

    // Filter out what must not be inserted, with a reason for each skip.
    const toImport = [];
    const seenTins = new Set();
    const seenPeople = new Set();

    for (const employee of employees) {
      const plantillaId = plantillaByKey.get(plantillaKey(employee.plantilla));

      if (!plantillaId) {
        skipped.push({ row: employee.row, reason: `plantilla item not found: ${employee.plantilla}` });
        continue;
      }
      if (occupiedPlantillas.has(plantillaId)) {
        skipped.push({ row: employee.row, reason: `plantilla item already occupied: ${employee.plantilla}` });
        continue;
      }
      if (employee.tin && existingTins.has(employee.tin)) {
        skipped.push({ row: employee.row, reason: `TIN already registered: ${employee.tin}` });
        continue;
      }
      if (employee.tin && seenTins.has(employee.tin)) {
        skipped.push({ row: employee.row, reason: `duplicate TIN in the sheet: ${employee.tin}` });
        continue;
      }
      const key = personKey(employee.firstName, employee.lastName, employee.dateOfBirth);
      if (key && (existingPeople.has(key) || seenPeople.has(key))) {
        skipped.push({ row: employee.row, reason: 'duplicate name + date of birth' });
        continue;
      }

      if (employee.tin) seenTins.add(employee.tin);
      if (key) seenPeople.add(key);
      toImport.push({ ...employee, plantillaId });
    }

    console.log(`Sheet: ${path.basename(FILE)}`);
    console.log(`Rows in sheet: ${rawRows.length}`);
    console.log(`Vacant rows skipped: ${skipped.filter((s) => s.reason.startsWith('vacant')).length}`);
    console.log(`Employees to import: ${toImport.length}`);
    if (skipped.length) {
      console.log('Skipped rows:');
      for (const s of skipped) console.log(`  row ${s.row}: ${s.reason}`);
    }

    if (!toImport.length) {
      console.log('\nNothing to import.');
      return;
    }

    // One transaction for the whole import.
    await connection.beginTransaction();

    const eligibilityIds = new Map();
    let inserted = 0;

    for (const employee of toImport) {
      const [personnel] = await connection.query(
        `INSERT INTO personnel
           (first_name, middle_name, last_name, sex, date_of_birth, civil_status, citizenship, tin_number, employment_type)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, 'Official')`,
        [
          employee.firstName,
          employee.middleName || null,
          employee.lastName,
          employee.sex || null,
          employee.dateOfBirth,
          employee.tin,
        ]
      );
      const personnelId = personnel.insertId;

      // Contact row is created empty, matching the add-employee flow.
      await connection.query(
        'INSERT INTO contact_information (personnel_id) VALUES (?)',
        [personnelId]
      );

      if (employee.eligibility) {
        let eligibilityId = eligibilityIds.get(employee.eligibility);
        if (!eligibilityId) {
          const [[found]] = await connection.query(
            'SELECT eligibility_id FROM eligibility WHERE eligibility_name = ?',
            [employee.eligibility]
          );
          if (found) {
            eligibilityId = found.eligibility_id;
          } else {
            const [created] = await connection.query(
              'INSERT INTO eligibility (eligibility_name) VALUES (?)',
              [employee.eligibility]
            );
            eligibilityId = created.insertId;
          }
          eligibilityIds.set(employee.eligibility, eligibilityId);
        }
        await connection.query(
          'INSERT INTO personnel_eligibility (personnel_id, eligibility_id) VALUES (?, ?)',
          [personnelId, eligibilityId]
        );
      }

      await connection.query(
        'INSERT INTO official_employment (personnel_id, plantilla_id, appointment_id, step) VALUES (?, ?, NULL, 1)',
        [personnelId, employee.plantillaId]
      );

      inserted += 1;
    }

    if (DRY_RUN) {
      await connection.rollback();
      console.log(`\nDry run: ${inserted} employee(s) validated and rolled back. Nothing saved.`);
    } else {
      await connection.commit();
      console.log(`\nImported ${inserted} employee(s) in one transaction.`);
    }
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('\nImport failed, nothing was saved:', err.message);
  process.exit(1);
});
