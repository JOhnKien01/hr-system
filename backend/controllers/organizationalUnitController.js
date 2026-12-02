const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');

const log = createLogger('organizational-unit');

// Office code prefix shared by every plantilla item number
// (OSEC-DOTrB-{position code}-{item number}-{year}), matching the
// convention employeeController uses for the same items.
const PLANTILLA_OFFICE_CODE = 'OSEC-DOTrB';

// GET /employees/organizational-units
//
// The dashboard's Organizational Overview: every organizational unit with the
// plantilla items assigned to it, read straight from organizational_units /
// plantilla_information.
//
// Occupancy follows the same rule as the vacant-plantilla dropdown and
// plantillaGuard: an item is Occupied only while a non-deleted, non-archived,
// non-trashed personnel row holds it through official_employment. Archived
// records never count, so an archived employee frees its item again.
//
// Response shape (consumed by src/utils/organizationalUnits.js):
//   { units: [{ code, name, totalPlantillaItems, plantillaItems: [
//       { id, itemNumber, positionTitle, personnelName, levelCode, levelName, status }
//   ]}]}
//
// `personnelName` is the full name of the employee holding that exact
// plantilla item through official_employment (null when the item is vacant),
// read from the personnel row itself — never inferred from a title or a unit.
exports.getOrganizationalUnitsOverview = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ou.unit_code, ou.unit_name,
         (
           SELECT COUNT(*)
           FROM plantilla_information p2
           WHERE p2.organizational_unit_id = ou.id
         ) AS total_plantilla_items,
         pl.plantilla_id,
         pos.position_code,
         pos.position_title,
         pl.item_number,
         pl.plantilla_year,
         plv.position_level_initial AS position_level_code,
         plv.position_level_name,
         (
           SELECT CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, ''))
           FROM official_employment oe
           JOIN personnel p ON p.personnel_id = oe.personnel_id
           WHERE oe.plantilla_id = pl.plantilla_id
             AND p.deleted_at IS NULL
             AND p.archived_at IS NULL
             AND p.trashed_at IS NULL
           ORDER BY oe.official_employment_id
           LIMIT 1
         ) AS personnel_name,
         CASE WHEN EXISTS (
           SELECT 1
           FROM official_employment oe
           JOIN personnel p ON p.personnel_id = oe.personnel_id
           WHERE oe.plantilla_id = pl.plantilla_id
             AND p.deleted_at IS NULL
             AND p.archived_at IS NULL
             AND p.trashed_at IS NULL
         ) THEN 'Occupied' ELSE 'Vacant' END AS occupancy_status
       FROM organizational_units ou
       LEFT JOIN plantilla_information pl ON pl.organizational_unit_id = ou.id
       LEFT JOIN positions pos ON pos.position_id = pl.position_id
       LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
       ORDER BY ou.unit_code, pos.position_code, pl.item_number, pl.plantilla_year`
    );

    const unitsByCode = new Map();
    for (const row of rows) {
      let unit = unitsByCode.get(row.unit_code);
      if (!unit) {
        unit = {
          code: row.unit_code,
          name: row.unit_name,
          totalPlantillaItems: Number(row.total_plantilla_items) || 0,
          plantillaItems: [],
        };
        unitsByCode.set(row.unit_code, unit);
      }

      // Units with no assigned plantilla rows still appear (LEFT JOIN): the
      // sidebar lists them, they simply have nothing to break down yet.
      if (!row.plantilla_id) continue;

      unit.plantillaItems.push({
        id: row.plantilla_id,
        itemNumber: `${PLANTILLA_OFFICE_CODE}-${row.position_code}-${row.item_number}-${row.plantilla_year}`,
        positionTitle: row.position_title,
        // A scalar subquery keeps one holder per item even if employment
        // rows repeat, so names never duplicate plantilla rows.
        personnelName: row.personnel_name || null,
        levelCode: row.position_level_code,
        levelName: row.position_level_name,
        status: row.occupancy_status,
      });
    }

    const units = [...unitsByCode.values()];
    log.info('list_organizational_units', {
      units: units.length,
      plantillaItems: units.reduce((total, unit) => total + unit.plantillaItems.length, 0),
    });
    res.json({ units });
  } catch (err) {
    log.error('list_organizational_units_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load organizational units. Please try again.' });
  }
};
