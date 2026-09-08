/**
 * Bulk-import your plantilla item master list (from the spreadsheet) into
 * the `positions` and `plantilla_information` tables of your `hris` database.
 *
 * PREREQUISITE — run this first, once, directly in your DB:
 *   ALTER TABLE plantilla_information DROP INDEX item_number;
 *   ALTER TABLE plantilla_information
 *   ADD UNIQUE KEY unique_plantilla_item (position_id, item_number, plantilla_year);
 *
 *   ALTER TABLE plantilla_information
 *     ADD COLUMN place_assignment_id INT DEFAULT NULL AFTER area_type_id;
 *   ALTER TABLE plantilla_information
 *     ADD CONSTRAINT plantilla_information_ibfk_7
 *     FOREIGN KEY (place_assignment_id) REFERENCES place_assignment (place_assignment_id);
 *
 * The first pair replaces the old single-column UNIQUE on item_number (which
 * broke, since raw sequence numbers like "98" are legitimately reused across
 * different position codes) with a composite unique key on
 * (position_id, item_number, plantilla_year) — matching what actually
 * makes a plantilla item unique in the real OSEC-DOTrB-{code}-{seq}-{year}
 * format. The second pair adds a place_assignment_id column so plantilla
 * rows can carry their office/section, not just their province/district.
 *
 * Usage:
 *   1. Place `plantilla_import.csv` in the same folder as this script.
 *   2. npm install mysql2 csv-parse    (if not already installed)
 *   3. HRIS_DB_PASSWORD=yourpassword node importplantilla.js
 *
 * CSV columns expected:
 *   position_code, position_title, item_sequence, plantilla_year,
 *   salary_grade, area_code, area_type, level, ppa_attribution,
 *   operating_unit, place_of_assignment
 *
 * What it does:
 *   - Loads area_code, area_type_code, position_level, operating_unit, and
 *     place_assignment lookup tables into memory (these are reference tables
 *     already seeded in your DB) and maps the spreadsheet's raw codes to
 *     their FK ids.
 *   - Rows whose area_code isn't found in `area_code` get area_id = NULL
 *     rather than being forced/rejected (per your call — known gaps: 96, 194).
 *   - Rows whose operating_unit isn't found in `operating_unit` get
 *     operating_unit_id = NULL rather than being forced/rejected.
 *   - Rows whose place_of_assignment isn't found in `place_assignment` (or
 *     is blank in the CSV) get place_assignment_id = NULL rather than being
 *     forced/rejected.
 *   - For each unique ppa_attribution value in the CSV, inserts it into
 *     `ppa_attribution` (or reuses the existing row if already present)
 *     and uses that id.
 *   - For each unique (position_code, position_title) pair, inserts a row
 *     into `positions` (skipping ones that already exist), and keeps a
 *     map of code+title -> position_id.
 *   - For every row, UPSERTs into `plantilla_information` keyed on
 *     (position_id, item_number, plantilla_year): if a matching row
 *     already exists, its salary_grade, ppa_attribution_id, area_id,
 *     area_type_id, place_assignment_id, position_level_id, and
 *     operating_unit_id are OVERWRITTEN with the CSV's current values;
 *     otherwise a new row is inserted.
 */

const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");
const mysql = require("mysql2/promise");

// --- Update these to match your actual DB config (or import from your existing config/db.js) ---
const DB_CONFIG = {
  host: "localhost",
  user: "root",
  password: process.env.local.HRIS_DB_PASSWORD,
  database: "hris",
};

async function main() {
  if (!DB_CONFIG.password) {
    console.error(
      "No DB password set. Set the HRIS_DB_PASSWORD environment variable before running, e.g.\n" +
      "  HRIS_DB_PASSWORD=yourpassword node importplantilla.js"
    );
    process.exit(1);
  }

  const csvPath = path.join(__dirname, "plantilla_import.csv");
  const csvText = fs.readFileSync(csvPath, "utf-8");
  const rows = parse(csvText, { columns: true, skip_empty_lines: true });

  console.log(`Loaded ${rows.length} rows from CSV.`);

  const connection = await mysql.createConnection(DB_CONFIG);

  try {
    await connection.beginTransaction();

    // --- Load reference/lookup tables into memory ---
    const [areaCodeRows] = await connection.query(
      `SELECT area_id, area_code_number FROM area_code`
    );
    const areaCodeMap = new Map(
      areaCodeRows.map((r) => [String(r.area_code_number), r.area_id])
    );

    const [areaTypeRows] = await connection.query(
      `SELECT area_type_id, area_initial FROM area_type_code`
    );
    const areaTypeMap = new Map(
      areaTypeRows.map((r) => [r.area_initial, r.area_type_id])
    );

    const [levelRows] = await connection.query(
      `SELECT position_level_id, position_level_initial FROM position_level`
    );
    const levelMap = new Map(
      levelRows.map((r) => [r.position_level_initial, r.position_level_id])
    );

    const [operatingUnitRows] = await connection.query(
      `SELECT operating_unit_id, operating_unit_initial FROM operating_unit`
    );
    const operatingUnitMap = new Map(
      operatingUnitRows.map((r) => [r.operating_unit_initial.trim(), r.operating_unit_id])
    );

    const [placeAssignmentRows] = await connection.query(
      `SELECT place_assignment_id, place_name FROM place_assignment`
    );
    const placeAssignmentMap = new Map(
      placeAssignmentRows.map((r) => [r.place_name.trim(), r.place_assignment_id])
    );

    console.log(
      `Loaded lookups: ${areaCodeMap.size} area codes, ${areaTypeMap.size} area types, ` +
      `${levelMap.size} position levels, ${operatingUnitMap.size} operating units, ` +
      `${placeAssignmentMap.size} place assignments.`
    );

    // --- Step 1: resolve / insert ppa_attribution values ---
    const uniquePpaValues = [
      ...new Set(rows.map((r) => r.ppa_attribution).filter(Boolean)),
    ];
    const ppaMap = new Map(); // attribute_value -> ppa_attribution_id

    for (const value of uniquePpaValues) {
      const [existing] = await connection.query(
        `SELECT ppa_attribution_id FROM ppa_attribution WHERE attribute_value = ?`,
        [value]
      );
      if (existing.length > 0) {
        ppaMap.set(value, existing[0].ppa_attribution_id);
      } else {
        const [result] = await connection.query(
          `INSERT INTO ppa_attribution (attribute_value) VALUES (?)`,
          [value]
        );
        ppaMap.set(value, result.insertId);
      }
    }
    console.log(`Resolved ${ppaMap.size} unique PPA attribution values.`);

    // --- Step 2: insert unique positions, build a code|title -> position_id map ---
    const positionIdMap = new Map(); // key: `${code}||${title}` -> position_id
    const uniquePairs = new Map();
    for (const row of rows) {
      const key = `${row.position_code}||${row.position_title}`;
      uniquePairs.set(key, {
        code: row.position_code,
        title: row.position_title,
      });
    }

    console.log(`Found ${uniquePairs.size} unique position code/title pairs.`);

    for (const [key, { code, title }] of uniquePairs) {
      const [existing] = await connection.query(
        `SELECT position_id FROM positions WHERE position_code = ? AND position_title = ?`,
        [code, title]
      );

      let positionId;
      if (existing.length > 0) {
        positionId = existing[0].position_id;
      } else {
        const [result] = await connection.query(
          `INSERT INTO positions (position_code, position_title) VALUES (?, ?)`,
          [code, title]
        );
        positionId = result.insertId;
      }

      positionIdMap.set(key, positionId);
    }

    console.log("Positions imported/matched.");

    // --- Step 3: insert new plantilla_information rows / overwrite existing ones ---
    // Existing rows from a previous import may already have position_id,
    // item_number, and plantilla_year set. For those, we UPDATE and overwrite
    // salary_grade, ppa_attribution_id, area_id, area_type_id,
    // place_assignment_id, position_level_id, and operating_unit_id
    // unconditionally with the values from this CSV.
    let inserted = 0;
    let updated = 0;
    const unmatchedAreaCodes = new Set();
    const unmatchedOperatingUnits = new Set();
    const unmatchedPlaceAssignments = new Set();

    for (const row of rows) {
      const key = `${row.position_code}||${row.position_title}`;
      const positionId = positionIdMap.get(key);

      const salaryGrade = row.salary_grade !== "" ? Number(row.salary_grade) : null;

      let areaId = null;
      if (row.area_code !== "") {
        if (areaCodeMap.has(row.area_code)) {
          areaId = areaCodeMap.get(row.area_code);
        } else {
          unmatchedAreaCodes.add(row.area_code);
        }
      }

      const areaTypeId = row.area_type ? areaTypeMap.get(row.area_type) ?? null : null;
      const positionLevelId = row.level ? levelMap.get(row.level) ?? null : null;
      const ppaAttributionId = row.ppa_attribution
        ? ppaMap.get(row.ppa_attribution) ?? null
        : null;

      let operatingUnitId = null;
      if (row.operating_unit) {
        if (operatingUnitMap.has(row.operating_unit)) {
          operatingUnitId = operatingUnitMap.get(row.operating_unit);
        } else {
          unmatchedOperatingUnits.add(row.operating_unit);
        }
      }

      let placeAssignmentId = null;
      if (row.place_of_assignment) {
        const placeKey = row.place_of_assignment.trim();
        if (placeAssignmentMap.has(placeKey)) {
          placeAssignmentId = placeAssignmentMap.get(placeKey);
        } else {
          unmatchedPlaceAssignments.add(row.place_of_assignment);
        }
      }

      const [existing] = await connection.query(
        `SELECT plantilla_id FROM plantilla_information
         WHERE position_id = ? AND item_number = ? AND plantilla_year = ?`,
        [positionId, row.item_sequence, row.plantilla_year]
      );

      if (existing.length > 0) {
        await connection.query(
          `UPDATE plantilla_information
           SET salary_grade = ?,
               ppa_attribution_id = ?,
               area_id = ?,
               area_type_id = ?,
               place_assignment_id = ?,
               position_level_id = ?,
               operating_unit_id = ?
           WHERE plantilla_id = ?`,
          [
            salaryGrade,
            ppaAttributionId,
            areaId,
            areaTypeId,
            placeAssignmentId,
            positionLevelId,
            operatingUnitId,
            existing[0].plantilla_id,
          ]
        );
        updated++;
        continue;
      }

      await connection.query(
        `INSERT INTO plantilla_information
          (position_id, item_number, plantilla_year, salary_grade,
           ppa_attribution_id, area_id, area_type_id, place_assignment_id,
           position_level_id, operating_unit_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          positionId,
          row.item_sequence,
          row.plantilla_year,
          salaryGrade,
          ppaAttributionId,
          areaId,
          areaTypeId,
          placeAssignmentId,
          positionLevelId,
          operatingUnitId,
        ]
      );
      inserted++;
    }

    await connection.commit();

    console.log(
      `Done. Inserted ${inserted} new rows, overwrote ${updated} existing rows.`
    );
    if (unmatchedAreaCodes.size > 0) {
      console.log(
        `Note: area_code value(s) [${[...unmatchedAreaCodes].join(", ")}] had no match in area_code table — area_id left NULL for those rows.`
      );
    }
    if (unmatchedOperatingUnits.size > 0) {
      console.log(
        `Note: operating_unit value(s) [${[...unmatchedOperatingUnits].join(", ")}] had no match in operating_unit table — operating_unit_id left NULL for those rows.`
      );
    }
    if (unmatchedPlaceAssignments.size > 0) {
      console.log(
        `Note: place_of_assignment value(s) [${[...unmatchedPlaceAssignments].join(", ")}] had no match in place_assignment table — place_assignment_id left NULL for those rows.`
      );
    }
  } catch (err) {
    await connection.rollback();
    console.error("Import failed, rolled back:", err);
  } finally {
    await connection.end();
  }
}

main();