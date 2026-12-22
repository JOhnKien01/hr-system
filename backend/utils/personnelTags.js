const { pool } = require('../config/db');
const { hasPermission } = require('./permissions');

// Shared helpers for personnel tags: validation, tag lookup for list/detail
// responses, and the read gate (tags are returned only when the caller holds
// tags.view).

const TAG_NAME_MAX_LENGTH = 30;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const TAG_ASSIGN_BATCH_MAX = 500;

// Tag name: trimmed, 1..30 characters, no control characters.
function normalizeTagName(value) {
  if (typeof value !== 'string') return '';
  // Keep inner single spaces, drop control characters.
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned || cleaned.length > TAG_NAME_MAX_LENGTH) return '';
  return cleaned;
}

// Color: 6-digit HEX only, normalized to uppercase (#RRGGBB).
function normalizeTagColor(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!HEX_COLOR_PATTERN.test(trimmed)) return '';
  return trimmed.toUpperCase();
}

function canViewTags(req) {
  return Boolean(req && hasPermission(req.permissions, 'tags', 'view'));
}

// One query for a page of personnel ids. Returns Map<personnel_id, tag[]>.
async function getTagsByPersonnelIds(ids, connection = pool) {
  const result = new Map();
  const unique = Array.from(
    new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  );
  if (!unique.length) return result;

  const placeholders = unique.map(() => '?').join(', ');
  const [rows] = await connection.query(
    `SELECT pt.personnel_id, t.tag_id, t.name, t.color
     FROM personnel_tags pt
     JOIN tags t ON t.tag_id = pt.tag_id
     WHERE pt.personnel_id IN (${placeholders})
     ORDER BY t.name, t.tag_id`,
    unique
  );
  for (const row of rows) {
    const list = result.get(row.personnel_id) || [];
    list.push({ tag_id: row.tag_id, name: row.name, color: row.color });
    result.set(row.personnel_id, list);
  }
  return result;
}

async function getTagsForPersonnel(personnelId, connection = pool) {
  const map = await getTagsByPersonnelIds([personnelId], connection);
  return map.get(Number(personnelId)) || [];
}

// Attaches `tags` to each row when the caller can view tags. `idKey` is the
// personnel id field the query returns (employee_id for all list/detail rows).
async function attachTags(rows, req, { idKey = 'employee_id' } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length || !canViewTags(req)) return list;
  const ids = list.map((row) => row && row[idKey]).filter((v) => v !== undefined && v !== null);
  const map = await getTagsByPersonnelIds(ids);
  for (const row of list) {
    row.tags = map.get(Number(row[idKey])) || [];
  }
  return list;
}

module.exports = {
  TAG_NAME_MAX_LENGTH,
  TAG_ASSIGN_BATCH_MAX,
  normalizeTagName,
  normalizeTagColor,
  canViewTags,
  getTagsByPersonnelIds,
  getTagsForPersonnel,
  attachTags,
};
