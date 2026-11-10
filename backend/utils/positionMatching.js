// Position Title History — matching helpers.
//
// service_record cannot identify a plantilla item on its own: the column set
// stores the designation text ("Admin. Aide IV", "TRO II") and the station
// ("DOTr-CAR"), never a plantilla_id. Until a record carries its own
// plantilla_id (see migrations/migrate_service_record_plantilla.js), the only
// available link between a historical appointment and a plantilla item is:
//
//   designation (position title)  +  station (operating unit / place)
//
// These helpers do that comparison deterministically and conservatively:
//   - titles are compared token by token after expanding the standard HR
//     abbreviations used in the imported records (Admin., Asst., Acctg., TRO,
//     CEO, ECET, ...), so "Admin. Aide IV" reaches "ADMINISTRATIVE AIDE IV";
//   - the occupational level (I, II, 2, ...) must match exactly — titles that
//     differ only by level are different plantilla items, not the same one;
//   - token counts must match, so "Clerk II" is never treated as
//     "Accounting Clerk II";
//   - a station only links to a unit when they share a distinctive token,
//     ignoring agency-only tokens (DOTr, LTO, ...) that would otherwise match
//     every record in the region.
//
// Nothing here invents a match: callers label a title+station match as
// "potential" when the same title is shared by more than one plantilla item in
// the same operating unit, because the database cannot distinguish them.

const PLANTILLA_OFFICE_CODE = 'OSEC-DOTrB';

// Item numbers are stored as three columns (position code, item number, year);
// the UI and the rest of the backend present them as one string.
function formatPlantillaNumber(row) {
  if (!row || !row.plantilla_id) return '—';
  return `${PLANTILLA_OFFICE_CODE}-${row.position_code}-${row.item_number}-${row.plantilla_year}`;
}

// Standard abbreviations that appear in the imported service records. Each
// entry expands to one or more words; the expansion is applied per token.
const TOKEN_EXPANSIONS = {
  admin: 'administrative',
  admn: 'administrative',
  asst: 'assistant',
  assist: 'assistant',
  acctg: 'accounting',
  acct: 'accounting',
  adof: 'administrative officer',
  ao: 'administrative officer',
  tro: 'transportation regulation officer',
  tdo: 'transportation development officer',
  svtdo: 'supervising transportation development officer',
  ceo: 'communications equipment operator',
  ecet: 'electronics and communications equipment technician',
  telof: 'telecommunications office',
  supg: 'supervising',
  supvg: 'supervising',
  mgmt: 'management',
  dev: 'development',
};

// Words that carry no identifying value when comparing designations.
const GENERIC_TITLE_TOKENS = new Set([
  'the', 'and', 'for', 'of', 'in', 'at', 'to', 'with', 'per',
]);

// Agency / office prefixes that appear in almost every station string. They
// never establish that a record belongs to a particular unit.
const STATION_STOP_TOKENS = new Set([
  'the', 'and', 'for', 'of', 'in', 'at', 'to', 'with',
  'dotr', 'dotc', 'dost', 'dict', 'icto', 'telof',
  'lto', 'nia', 'dar', 'decs', 'deped', 'doh', 'dole', 'dti', 'neda',
  'office', 'division', 'section', 'unit', 'services', 'service',
  'co', 'ro', 'regional', 'region', 'central', 'national',
]);

const ROMAN_LEVELS = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
};

const LEVEL_TOKEN = /^(i{1,3}|iv|v|vi{1,3}|ix|x|\d{1,2})$/i;

// "ADMINISTRATIVE AIDE VI, EO 366" and "AO I (Cashier I)" carry decorations
// that are not part of the title: EO/NOSCA references and parenthetical
// aliases. Both are stripped before comparison.
function stripDecorations(value) {
  return String(value ?? '')
    .replace(/[“”"]/g, '')
    .replace(/\(\s*[^)]*\)/g, ' ')
    .replace(/\b,?\s*e\.?\s*o\.?\s*(?:no\.?\s*)?\d+\b/gi, ' ')
    .replace(/[.,;:_/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function expandToken(token) {
  return TOKEN_EXPANSIONS[token] || token;
}

function rawTokens(value) {
  return stripDecorations(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// Unit, place and station names keep their parenthetical content: "DOTr-CAR
// (RO)" is the regional office, not just "DOTr". Only titles strip aliases.
function plainTokens(value) {
  return String(value ?? '')
    .replace(/[“”"]/g, '')
    .replace(/[.,;:_/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function expandTokens(tokens) {
  return tokens.flatMap((token) => expandToken(token).split(' '));
}

/**
 * Split a title into its comparable parts.
 * Returns { tokens, level, key } where `level` is the normalized occupational
 * level ("3" for III, "2" for 2) or null, and `key` is a cheap equality key.
 */
function analyzeTitle(value) {
  const expanded = expandTokens(rawTokens(value));
  let level = null;
  if (expanded.length && LEVEL_TOKEN.test(expanded[expanded.length - 1])) {
    const last = expanded[expanded.length - 1].toLowerCase();
    level = String(ROMAN_LEVELS[last] ?? Number(last));
    expanded.pop();
  }
  const tokens = expanded.filter(Boolean);
  return {
    tokens,
    level,
    key: `${tokens.join(' ')}${level ? ` #${level}` : ''}`,
  };
}

// One-to-one token matching that tolerates the abbreviations the import left
// behind ("stat" -> "statistician") without allowing missing or extra words.
function tokensAlign(left, right) {
  if (!left.length || left.length !== right.length) return false;

  const used = new Set();
  let specificMatches = 0;

  for (const token of left) {
    let matchedIndex = -1;
    for (let index = 0; index < right.length; index += 1) {
      if (used.has(index)) continue;
      const candidate = right[index];
      const matches =
        token === candidate ||
        (candidate.startsWith(token) && token.length >= 3) ||
        (token.startsWith(candidate) && candidate.length >= 3);
      if (matches) {
        matchedIndex = index;
        break;
      }
    }
    if (matchedIndex === -1) return false;
    used.add(matchedIndex);
    if (!GENERIC_TITLE_TOKENS.has(token)) specificMatches += 1;
  }

  return specificMatches > 0;
}

/**
 * Compare two analyzed titles (see analyzeTitle).
 * Levels must match exactly; both missing is treated as equal.
 */
function titlesAlign(left, right) {
  if (!left || !right) return false;
  if (!left.tokens.length || !right.tokens.length) return false;
  if ((left.level || null) !== (right.level || null)) return false;
  return tokensAlign(left.tokens, right.tokens);
}

function tokensForKey(value) {
  return new Set(expandTokens(plainTokens(value)));
}

/**
 * Does this station string point at the given position's unit/place?
 * `position` may carry unitName, operatingUnitName and placeName; any shared
 * distinctive token counts as support.
 */
function stationMatches(position, station) {
  const stationTokens = tokensForKey(station);
  if (!stationTokens.size) return false;

  const targetTokens = new Set([
    ...tokensForKey(position.unitName),
    ...tokensForKey(position.operatingUnitName),
    ...tokensForKey(position.placeName),
  ]);

  for (const token of stationTokens) {
    if (STATION_STOP_TOKENS.has(token)) continue;
    if (targetTokens.has(token)) return true;
  }
  return false;
}

/**
 * Parse the plantilla item number for search: every non-alphanumeric character
 * is removed so "OSEC-DOTrB-12-3-2017" matches a query of "12 3 2017".
 */
function normalizeItemNumber(value) {
  return String(value ?? '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}

module.exports = {
  PLANTILLA_OFFICE_CODE,
  STATION_STOP_TOKENS,
  analyzeTitle,
  formatPlantillaNumber,
  normalizeItemNumber,
  stationMatches,
  titlesAlign,
};
