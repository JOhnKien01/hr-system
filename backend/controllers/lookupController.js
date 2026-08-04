const pool = require('../config/db').pool;

// Whitelisted table configs — table/column names here are hardcoded, never
// taken from user input, so building queries with them is safe from injection.
const LOOKUP_CONFIG = {
  positions: {
    table: 'positions',
    idColumn: 'position_id',
    autoIncrement: true,
    fields: ['position_code', 'position_title'],
  },
  operatingUnits: {
    table: 'operating_units',
    idColumn: 'operating_unit_id',
    autoIncrement: true,
    fields: ['operating_unit_name'],
  },
  placesOfAssignment: {
    table: 'places_of_assignment',
    idColumn: 'place_id',
    autoIncrement: true,
    fields: ['place_name'],
  },
  areaCodes: {
    table: 'area_codes',
    idColumn: 'area_code',
    autoIncrement: false, // manually-assigned int PK
    fields: ['area_code', 'area_name'],
  },
  areaTypes: {
    table: 'area_types',
    idColumn: 'area_type_code',
    autoIncrement: false, // manually-assigned varchar PK
    fields: ['area_type_code', 'area_type_name'],
  },
  positionLevels: {
    table: 'position_levels',
    idColumn: 'position_level_code',
    autoIncrement: false,
    fields: ['position_level_code', 'position_level_name'],
  },
  employmentStatuses: {
    table: 'employment_statuses',
    idColumn: 'employment_status_code',
    autoIncrement: false,
    fields: ['employment_status_code', 'employment_status_name'],
  },
};

function getConfig(key, res) {
  const config = LOOKUP_CONFIG[key];
  if (!config) {
    res.status(404).json({ error: `Unknown lookup type: ${key}` });
    return null;
  }
  return config;
}

// POST /api/lookups/:key
exports.createLookup = async (req, res) => {
  const config = getConfig(req.params.key, res);
  if (!config) return;

  const { fields, table } = config;
  const values = fields.map((f) => req.body[f]);

  if (values.some((v) => v === undefined || v === null || v === '')) {
    return res.status(400).json({
      error: `All fields are required: ${fields.join(', ')}`,
    });
  }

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
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This entry already exists' });
    }
    res.status(500).json({ error: err.message });
  }
};

// PUT /api/lookups/:key/:id
// NOTE: only updates non-PK fields. For non-auto-increment tables (area_codes,
// area_types, position_levels, employment_statuses), the code itself is the
// primary key and isn't editable here — delete and re-add if the code needs
// to change.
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

  if (setClauses.length === 0) {
    return res.status(400).json({ error: 'No editable fields provided' });
  }

  values.push(req.params.id);

  try {
    const [result] = await pool.query(
      `UPDATE ${table} SET ${setClauses.join(', ')} WHERE ${idColumn} = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.status(200).json({ message: 'Updated successfully' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This name/value is already in use' });
    }
    res.status(500).json({ error: err.message });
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
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.status(200).json({ message: 'Deleted successfully' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
      return res.status(409).json({
        error: 'This entry is still assigned to one or more employees and cannot be deleted',
      });
    }
    res.status(500).json({ error: err.message });
  }
};