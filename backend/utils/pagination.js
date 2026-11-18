/**
 * Parse and clamp pagination parameters.
 *
 * Enforces safe limits to prevent expensive scans and malformed queries:
 * - LIMIT is clamped to 1‑200 (default 100)
 * - OFFSET is forced to >= 0 (default 0, meaning 'first page')
 * - Non‑numeric or out‑of‑range values fall back to the defaults.
 *
 * This mirrors the pattern used in notification routes and keeps all client
 * listers bounded regardless of their parameters.
 */
function parsePagination(query = {}) {
  const rawLimit = Number(query.limit);
  const rawOffset = Number(query.offset);

  const DEFAULT_LIMIT = 100;
  const MAX_LIMIT = 200;

  // Clamp limit: 1 to MAX_LIMIT, default if absent or invalid
  const limit = Number.isInteger(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT)
    : DEFAULT_LIMIT;

  // Clamp offset: 0 or greater, default to empty offset (first page)
  const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

  return { limit, offset };
}

module.exports = { parsePagination };