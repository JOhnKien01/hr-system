const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const {
  TAG_ASSIGN_BATCH_MAX,
  normalizeTagName,
  normalizeTagColor,
} = require('../utils/personnelTags');

const log = createLogger('tags');

const TAG_COLUMNS = 'tag_id, name, color, created_by, created_at, updated_at';
const DEFAULT_TAG_COLOR = '#3B82F6';
const BAD_REQUEST_ERROR = 'Could not complete the tag request. Please try again.';

function parseTagId(raw) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parsePersonnelIds(value) {
  if (!Array.isArray(value)) {
    return { error: 'personnel_ids must be an array of record ids.', fields: { personnel_ids: 'Required' } };
  }
  const ids = [];
  for (const item of value) {
    const id = Number(item);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return { error: 'personnel_ids must contain positive record ids.', fields: { personnel_ids: 'Invalid record id' } };
    }
    if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) {
    return { error: 'Select at least one record.', fields: { personnel_ids: 'Required' } };
  }
  if (ids.length > TAG_ASSIGN_BATCH_MAX) {
    return {
      error: `You can apply a tag to at most ${TAG_ASSIGN_BATCH_MAX} records at a time.`,
      fields: { personnel_ids: `Maximum ${TAG_ASSIGN_BATCH_MAX} records` },
    };
  }
  return { ids };
}

async function fetchTag(tagId) {
  const [rows] = await pool.query(`SELECT ${TAG_COLUMNS} FROM tags WHERE tag_id = ? LIMIT 1`, [tagId]);
  return rows[0] || null;
}

async function tagNameExists(name, excludeTagId = null) {
  const params = [name];
  let sql = 'SELECT tag_id FROM tags WHERE name = ?';
  if (excludeTagId) {
    sql += ' AND tag_id <> ?';
    params.push(excludeTagId);
  }
  const [rows] = await pool.query(`${sql} LIMIT 1`, params);
  return rows.length > 0;
}

async function missingPersonnelIds(ids) {
  const placeholders = ids.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT personnel_id FROM personnel WHERE personnel_id IN (${placeholders})`,
    ids
  );
  const found = new Set(rows.map((row) => Number(row.personnel_id)));
  return ids.filter((id) => !found.has(id));
}

// GET /api/tags — shared tag list, sorted by name.
exports.listTags = async (_req, res) => {
  try {
    const [rows] = await pool.query(`SELECT ${TAG_COLUMNS} FROM tags ORDER BY name, tag_id`);
    res.json({ data: rows });
  } catch (err) {
    log.error('list_tags_failed', { error: formatError(err) });
    res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};

// POST /api/tags — create a tag.
exports.createTag = async (req, res) => {
  try {
    const body = req.body || {};
    const name = normalizeTagName(body.name);
    const fields = {};
    if (!name) fields.name = 'Tag name is required (1 to 30 characters).';

    let color = DEFAULT_TAG_COLOR;
    if (body.color !== undefined && body.color !== null && String(body.color).trim() !== '') {
      color = normalizeTagColor(body.color);
      if (!color) fields.color = 'Color must be a HEX code like #3B82F6.';
    }
    if (Object.keys(fields).length) {
      return res.status(400).json({ error: 'Please correct the tag details.', fields });
    }

    if (await tagNameExists(name)) {
      return res.status(409).json({
        error: 'A tag with this name already exists.',
        fields: { name: 'Duplicate tag name' },
      });
    }

    let insertId;
    try {
      const [result] = await pool.query(
        'INSERT INTO tags (name, color, created_by) VALUES (?, ?, ?)',
        [name, color, req.user?.id ?? null]
      );
      insertId = result.insertId;
    } catch (err) {
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          error: 'A tag with this name already exists.',
          fields: { name: 'Duplicate tag name' },
        });
      }
      throw err;
    }

    const tag = await fetchTag(insertId);
    log.info('create_tag', { tagId: insertId, name });
    return res.status(201).json({ tag });
  } catch (err) {
    log.error('create_tag_failed', { error: formatError(err) });
    return res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};

// PUT /api/tags/:id — rename and/or recolor a tag.
exports.updateTag = async (req, res) => {
  try {
    const tagId = parseTagId(req.params.id);
    if (!tagId) return res.status(400).json({ error: 'Invalid tag id.' });

    const existing = await fetchTag(tagId);
    if (!existing) return res.status(404).json({ error: 'Tag not found.' });

    const body = req.body || {};
    const fields = {};
    const sets = [];
    const params = [];

    if (body.name !== undefined) {
      const name = normalizeTagName(body.name);
      if (!name) {
        fields.name = 'Tag name is required (1 to 30 characters).';
      } else if (name !== existing.name && (await tagNameExists(name, tagId))) {
        return res.status(409).json({
          error: 'A tag with this name already exists.',
          fields: { name: 'Duplicate tag name' },
        });
      } else {
        sets.push('name = ?');
        params.push(name);
      }
    }
    if (body.color !== undefined) {
      const color = normalizeTagColor(body.color);
      if (!color) fields.color = 'Color must be a HEX code like #3B82F6.';
      else {
        sets.push('color = ?');
        params.push(color);
      }
    }
    if (Object.keys(fields).length) {
      return res.status(400).json({ error: 'Please correct the tag details.', fields });
    }
    if (!sets.length) {
      return res.status(400).json({ error: 'Provide a name or a color to update.' });
    }

    try {
      await pool.query(`UPDATE tags SET ${sets.join(', ')} WHERE tag_id = ?`, [...params, tagId]);
    } catch (err) {
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          error: 'A tag with this name already exists.',
          fields: { name: 'Duplicate tag name' },
        });
      }
      throw err;
    }

    const tag = await fetchTag(tagId);
    log.info('update_tag', { tagId });
    return res.json({ tag });
  } catch (err) {
    log.error('update_tag_failed', { error: formatError(err) });
    return res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};

// DELETE /api/tags/:id — delete a tag; links cascade.
exports.deleteTag = async (req, res) => {
  try {
    const tagId = parseTagId(req.params.id);
    if (!tagId) return res.status(400).json({ error: 'Invalid tag id.' });

    const [result] = await pool.query('DELETE FROM tags WHERE tag_id = ?', [tagId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Tag not found.' });

    log.info('delete_tag', { tagId });
    return res.json({ message: 'Tag deleted' });
  } catch (err) {
    log.error('delete_tag_failed', { error: formatError(err) });
    return res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};

// POST /api/tags/:id/assign — apply the tag to one or more records.
exports.assignTag = async (req, res) => {
  try {
    const tagId = parseTagId(req.params.id);
    if (!tagId) return res.status(400).json({ error: 'Invalid tag id.' });

    const existing = await fetchTag(tagId);
    if (!existing) return res.status(404).json({ error: 'Tag not found.' });

    const parsed = parsePersonnelIds(req.body?.personnel_ids);
    if (parsed.error) return res.status(400).json({ error: parsed.error, fields: parsed.fields });

    const missing = await missingPersonnelIds(parsed.ids);
    if (missing.length) {
      return res.status(400).json({
        error: 'One or more personnel records were not found.',
        fields: { personnel_ids: 'Unknown record id' },
      });
    }

    const values = parsed.ids.map((id) => [id, tagId, req.user?.id ?? null]);
    const [result] = await pool.query(
      'INSERT IGNORE INTO personnel_tags (personnel_id, tag_id, assigned_by) VALUES ?',
      [values]
    );

    log.info('assign_tag', { tagId, requested: parsed.ids.length, assigned: result.affectedRows });
    return res.json({ message: 'Tag applied', assigned: result.affectedRows });
  } catch (err) {
    log.error('assign_tag_failed', { error: formatError(err) });
    return res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};

// DELETE /api/tags/:id/assign — remove the tag from one or more records.
exports.unassignTag = async (req, res) => {
  try {
    const tagId = parseTagId(req.params.id);
    if (!tagId) return res.status(400).json({ error: 'Invalid tag id.' });

    const existing = await fetchTag(tagId);
    if (!existing) return res.status(404).json({ error: 'Tag not found.' });

    const parsed = parsePersonnelIds(req.body?.personnel_ids);
    if (parsed.error) return res.status(400).json({ error: parsed.error, fields: parsed.fields });

    const placeholders = parsed.ids.map(() => '?').join(', ');
    const [result] = await pool.query(
      `DELETE FROM personnel_tags WHERE tag_id = ? AND personnel_id IN (${placeholders})`,
      [tagId, ...parsed.ids]
    );

    log.info('unassign_tag', { tagId, removed: result.affectedRows });
    return res.json({ message: 'Tag removed', removed: result.affectedRows });
  } catch (err) {
    log.error('unassign_tag_failed', { error: formatError(err) });
    return res.status(500).json({ error: BAD_REQUEST_ERROR });
  }
};
