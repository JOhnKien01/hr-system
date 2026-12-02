// One ACTIVE official employee per plantilla item — the vacancy rule shared
// by every assigner (restore from archive/trash, employee creation).
//
// findPlantillaOccupant() locks the plantilla_information row FOR UPDATE
// first, so concurrent transactions that would assign the same item serialize
// at this point until the first one commits or rolls back. The occupant check
// mirrors the vacant-plantilla dropdown convention in employeeController
// (official_employment joined to a personnel row that is not archived,
// trashed, or deleted) — archived records never count as active occupants.
class PlantillaConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlantillaConflictError';
    this.status = 409;
  }
}

// Returns the active occupant of the plantilla item (with the item's details
// for the error message), excluding excludePersonnelId (the record being
// restored owns the item again), or null when the item is vacant.
// Must be called inside the caller's transaction.
async function findPlantillaOccupant(connection, plantillaId, excludePersonnelId = 0) {
  if (!plantillaId) return null;

  // Serialize competing create/restore transactions on the same item. The
  // explicit FOR UPDATE guarantees the lock even when no occupant rows exist.
  await connection.query(
    'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ? FOR UPDATE',
    [plantillaId]
  );

  const [rows] = await connection.query(
    `SELECT p.personnel_id,
       CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
       pl.item_number, pl.plantilla_year, pos.position_code, pos.position_title
     FROM official_employment oe
     JOIN personnel p ON p.personnel_id = oe.personnel_id
     JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
     LEFT JOIN positions pos ON pos.position_id = pl.position_id
     WHERE oe.plantilla_id = ?
       AND p.personnel_id <> ?
       AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
     FOR UPDATE`,
    [plantillaId, excludePersonnelId]
  );
  return rows[0] || null;
}

// User-facing conflict message. verb is "restored" or "created".
function plantillaConflictMessage(row, occupantName, verb) {
  const item = [row.position_code, row.item_number, row.plantilla_year]
    .filter(Boolean)
    .join('-');
  const label = item || row.plantilla_id || 'position';
  const title = row.position_title ? ` (${row.position_title})` : '';
  const closing =
    verb === 'created' ? 'before creating this record'
      : verb === 'restored' ? 'before restoring this record'
        : verb === 'updated' ? 'before moving this record'
          : 'before processing this promotion';
  return (
    `The employee cannot be ${verb} because plantilla position ${label}${title} is already ` +
    `occupied by another active official employee${occupantName ? ` — ${occupantName}` : ''}. ` +
    `Please resolve the plantilla assignment conflict ${closing}.`
  );
}

module.exports = { PlantillaConflictError, findPlantillaOccupant, plantillaConflictMessage };
