const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');

const log = createLogger('lookup');

// Whitelisted table configs — table/column names here are hardcoded, never
// taken from user input, so building queries with them is safe from injection.
//
// areaCodes was removed — there's no area_codes table in the database.
// area_type (R/P/D/M/F, via area_types) already covers that concept.
// Exported so the shared validation middleware (middleware/validators.js)
// can reuse the same field definitions instead of duplicating them.
const LOOKUP_CONFIG = {
  positions: {
    table: 'positions',
    idColumn: 'position_id',
    autoIncrement: true,
    fields: ['position_code', 'position_title'],
  },
  operatingUnits: {
    table: 'operating_unit',
    idColumn: 'operating_unit_id',
    autoIncrement: true,
    fields: ['operating_unit_name'],
  },
  placesOfAssignment: {
    table: 'place_assignment',
    idColumn: 'place_assignment_id',
    autoIncrement: true,
    fields: ['place_name'],
  },
  areaTypes: {
    table: 'area_type_code',
    idColumn: 'area_type_id',
    autoIncrement: true,
    fields: ['area_initial', 'area_type_name'],
  },
  positionLevels: {
    table: 'position_level',
    idColumn: 'position_level_id',
    autoIncrement: true,
    fields: ['position_level_initial', 'position_level_name'],
  },
  employmentStatuses: {
    table: 'employment_statuses',
    idColumn: 'employment_status_id',
    autoIncrement: true,
    fields: ['status_initial', 'status_name'],
  },
};

function getConfig(key, res) {
  const config = LOOKUP_CONFIG[key];
  if (!config) {
    log.warn('lookup_unknown_type', { lookupType: key });
    res.status(404).json({ error: `Unknown lookup type: ${key}` });
    return null;
  }
  return config;
}

exports.LOOKUP_CONFIG = LOOKUP_CONFIG;

// POST /api/lookups/:key/bulk
// Body: { values: ['Casual', 'Contractual', ...] }
// Reuses existing entries (case-insensitive) and creates missing ones in one
// call. Returns id+name pairs so importers can map unknown values to rows.
// Currently only employmentStatuses exposes this; other keys fall through to
// the generic single-value path of their configured name field.
exports.bulkCreateLookup = async (req, res) => {
  const config = getConfig(req.params.key, res);
  if (!config) return;

  const { fields, table, idColumn } = config;
  const values = Array.isArray(req.body.values)
    ? [...new Set(req.body.values.map((value) => String(value ?? '').trim()).filter(Boolean))]
    : [];
  if (values.length === 0) {
    log.warn('lookup_bulk_no_values', { lookupType: req.params.key });
    return res.status(400).json({ error: 'No values provided' });
  }

  // Only single-text-field lookups are safe to auto-create generically.
  const nameField = fields.find((field) => /name$/i.test(field));
  if (!nameField) {
    log.warn('lookup_bulk_unsupported', { lookupType: req.params.key });
    return res.status(400).json({ error: 'This lookup type does not support bulk creation' });
  }

  try {
    const [existingRows] = await pool.query(`SELECT ${idColumn} AS id, ${nameField} AS name FROM ${table}`);
    const byName = new Map(existingRows.map((row) => [String(row.name).trim().toLowerCase(), row]));

    const results = [];
    for (const value of values) {
      const match = byName.get(value.toLowerCase());
      if (match) {
        results.push({ id: match.id, name: match.name });
        continue;
      }
      const [created] = await pool.query(
        `INSERT INTO ${table} (${nameField}) VALUES (?)`,
        [value]
      );
      results.push({ id: created.insertId, name: value });
    }

    res.status(200).json({ entries: results });
    log.info('lookup_bulk_ok', {
      lookupType: req.params.key,
      requested: values.length,
      entriesReturned: results.length,
    });
  } catch (err) {
    log.error('lookup_bulk_failed', { lookupType: req.params.key, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the lookup request. Please try again.' });
  }
};

// POST /api/lookups/:key
exports.createLookup = async (req, res) => {
  const config = getConfig(req.params.key, res);
  if (!config) return;

  const { fields, table } = config;
  const values = fields.map((f) => req.body[f]);

  try {
    const columns = fields.join(', ');
    const placeholders = fields.map(() => '?').join(', ');

    const [result] = await pool.query(
      `INSERT INTO ${table} (${columns}) VALUES (${placeholders})`,
      values
    );

    res.status(201).json({
      message: 'Added successfully',
      insertId: result.insertId, // only meaningful for auto-increment tables
    });
    log.info('lookup_create_ok', {
      lookupType: req.params.key,
      insertId: result.insertId,
      fields: config.fields,
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      log.warn('lookup_create_duplicate', { lookupType: req.params.key });
      return res.status(409).json({ error: 'This entry already exists' });
    }
    log.error('lookup_create_failed', { lookupType: req.params.key, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the lookup request. Please try again.' });
  }
};

// PUT /api/lookups/:key/:id
// NOTE: only updates non-PK fields. All lookup tables use auto-increment int
// primary keys, so code/initial fields (area_initial, status_initial, ...) are
// ordinary editable columns here, not PKs.
exports.updateLookup = async (req, res) => {
  const config = getConfig(req.params.key, res);
  if (!config) return;

  const { fields, table, idColumn, autoIncrement } = config;
  const editableFields = autoIncrement ? fields : fields.filter((f) => f !== idColumn);

  const setClauses = [];
  const values = [];

  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      setClauses.push(`${field} = ?`);
      values.push(req.body[field]);
    }
  }

  values.push(req.params.id);

  try {
    const [result] = await pool.query(
      `UPDATE ${table} SET ${setClauses.join(', ')} WHERE ${idColumn} = ?`,
      values
    );

    if (result.affectedRows === 0) {
      log.warn('lookup_update_not_found', { lookupType: req.params.key, id: req.params.id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.status(200).json({ message: 'Updated successfully' });
    log.info('lookup_update_ok', { lookupType: req.params.key, id: req.params.id });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      log.warn('lookup_update_duplicate', { lookupType: req.params.key, id: req.params.id });
      return res.status(409).json({ error: 'This name/value is already in use' });
    }
    log.error('lookup_update_failed', { lookupType: req.params.key, id: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the lookup request. Please try again.' });
  }
};

// DELETE /api/lookups/:key/:id
exports.deleteLookup = async (req, res) => {
  const config = getConfig(req.params.key, res);
  if (!config) return;

  const { table, idColumn } = config;

  try {
    const [result] = await pool.query(
      `DELETE FROM ${table} WHERE ${idColumn} = ?`,
      [req.params.id]
    );

    if (result.affectedRows === 0) {
      log.warn('lookup_delete_not_found', { lookupType: req.params.key, id: req.params.id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.status(200).json({ message: 'Deleted successfully' });
    log.info('lookup_delete_ok', { lookupType: req.params.key, id: req.params.id });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
      log.warn('lookup_delete_in_use', { lookupType: req.params.key, id: req.params.id });
      return res.status(409).json({
        error: 'This entry is still assigned to one or more employees and cannot be deleted',
      });
    }
    log.error('lookup_delete_failed', { lookupType: req.params.key, id: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the lookup request. Please try again.' });
  }
};