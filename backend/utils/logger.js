// utils/logger.js
//
// Structured diagnostic logger for the HRMS backend.
//
// Provides:
//   * Levels: DEBUG / INFO / WARN / ERROR (threshold set via LOG_LEVEL).
//   * Per-request correlation IDs that follow an async request automatically
//     (AsyncLocalStorage) so a single user action can be traced from the
//     request middleware through controllers and into DB queries.
//   * Redaction of sensitive keys (passwords, tokens, keys, cookies) so they
//     are never written to the log.
//   * Two output formats: human-readable lines (default) or pure JSON lines
//     via LOG_FORMAT=json for machine parsing.
//
// Usage:
//   const log = require('../utils/logger').createLogger('employee');
//   log.info('create_employee', { userId: 123 });

const { AsyncLocalStorage } = require('node:async_hooks');
const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

// Each request runs inside its own AsyncLocalStorage store carrying the
// correlation id, so every log call below it knows the id with zero plumbing.
const requestContext = new AsyncLocalStorage();

const LEVELS = { DEBUG: 10, INFO: 20, WARN: 30, ERROR: 40 };

const LEVEL_NAME = (process.env.LOG_LEVEL || 'INFO').toUpperCase();
const THRESHOLD = LEVELS[LEVEL_NAME] ?? LEVELS.INFO;
const FORMAT_JSON = String(process.env.LOG_FORMAT || 'text').toLowerCase() === 'json';

// Keys that are never written out (case-insensitive substring match).
const REDACT_PATTERN = /pass(word|wd)?|token|authorization|auth|secret|api[-_ ]?key|session|cookie|set-cookie|bearer/i;

// Recursively replaces sensitive values with a placeholder. Used on the
// context objects before they are serialized.
function redact(value, depth = 0) {
  if (value === null || value === undefined || depth > 5) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Error) return formatError(value, depth);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = REDACT_PATTERN.test(key)
      ? '[REDACTED]'
      : redact(value[key], depth + 1);
  }
  return out;
}

// Turns an Error into a structured, bounded object with the full stack.
function formatError(err, _depth = 0) {
  return {
    message: err.message || String(err),
    name: err.name,
    code: err.code,
    errno: err.errno,
    sqlState: err.sqlState,
    sqlMessage: err.sqlMessage,
    field: err.field,
    stack: err.stack,
  };
}

// Serialises an argument into the "context" portion of the log entry.
function serialise(value) {
  if (value instanceof Error) return JSON.stringify(formatError(value));
  try {
    return JSON.stringify(redact(value));
  } catch {
    return JSON.stringify(String(value));
  }
}

function currentRequestId() {
  const store = requestContext.getStore();
  return store && store.requestId ? store.requestId : null;
}

// Runs `fn` inside a request context so every log (and DB query) below it
// carries `requestId`.
function runWithRequestId(requestId, fn) {
  return requestContext.run({ requestId }, fn);
}

// Optional file sink: set LOG_FILE (e.g. logs/app.log) to keep a copy of every
// line on disk, which survives a closed terminal. Relative paths resolve from
// backend/. Console output is always kept. The file is replaced on each backend
// start so old runs do not pile up in it.
let fileStream = null;
function logFile() {
  if (!process.env.LOG_FILE) return null;
  if (!fileStream) {
    const target = path.resolve(__dirname, '..', process.env.LOG_FILE);
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fileStream = fs.createWriteStream(target, { flags: 'w' });
      fileStream.on('error', () => { fileStream = null; });
    } catch {
      return null;
    }
  }
  return fileStream;
}

function writeLine(level, plainLine, consoleLine) {
  const sink = logFile();
  if (sink) sink.write(`${plainLine}\n`);
  if (level === 'ERROR') console.error(consoleLine);
  else if (level === 'WARN') console.warn(consoleLine);
  else console.log(consoleLine);
}

// Core emit function.
function emit(level, module, message, context) {
  if (LEVELS[level] < THRESHOLD) return;

  const ts = new Date().toISOString();
  const requestId = currentRequestId();
  const contextSerialized = context === undefined || context === null
    ? ''
    : ` ${serialise(context)}`;

  if (FORMAT_JSON) {
    const line = JSON.stringify({
      ts,
      level,
      module,
      requestId,
      msg: message,
      ctx: context === undefined || context === null ? null : redact(context),
    });
    writeLine(level, line, line);
    return;
  }

  // File lines stay plain (no ANSI escapes) so they are greppable.
  const plainMeta = [ts, level.padEnd(5), module.padEnd(12), requestId ? `req=${requestId}` : 'req=-'].join(' ');
  const plainLine = `${plainMeta} ${message}${contextSerialized}`;

  const coloredLevel = level === 'ERROR'
    ? '\x1b[31mERROR\x1b[0m'
    : level === 'WARN'
      ? '\x1b[33mWARN \x1b[0m'
      : level === 'INFO'
        ? '\x1b[36mINFO \x1b[0m'
        : 'DEBUG';

  const meta = [
    ts,
    coloredLevel,
    module.padEnd(12),
    requestId ? `req=${requestId}` : 'req=-',
  ].join(' ');

  writeLine(level, plainLine, `${meta} ${message}${contextSerialized}`);
}

// Factory: returns a logger bound to a module name.
function createLogger(module) {
  return {
    debug: (message, context) => emit('DEBUG', module, message, context),
    info: (message, context) => emit('INFO', module, message, context),
    warn: (message, context) => emit('WARN', module, message, context),
    error: (message, context) => emit('ERROR', module, message, context),
  };
}

module.exports = {
  createLogger,
  runWithRequestId,
  currentRequestId,
  formatError,
  redact,
  util,
};