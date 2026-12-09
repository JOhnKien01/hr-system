// utils/recordFileStore.js
//
// Persistent storage for audit-related files (generated certificates).
//
// Files live OUTSIDE the database, under backend/storage/<kind>/; the DB keeps
// only the stored name, size and sha256. Stored names are generated here from
// the caller's idempotency key (or the content hash), never from a
// user-supplied filename, so a request can never choose a path.
//
// Nothing under backend/storage is served statically: every download goes
// through the authenticated /api routes, which resolve the stored name back
// to a file inside the storage root.

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const STORAGE_ROOT = path.resolve(__dirname, '..', 'storage');
const KINDS = new Set(['certificates']);
const EXTENSIONS = new Set(['.pdf', '.xlsx', '.csv']);

// A generated certificate or a retained export is a few pages / a workbook —
// 40 MB is far above any real document and still bounds a request.
const MAX_FILE_BYTES = 40 * 1024 * 1024;

function kindDir(kind) {
  if (!KINDS.has(kind)) throw new Error('Unknown storage kind.');
  return path.join(STORAGE_ROOT, kind);
}

// The only place a stored filename is built. The stem HASHES the idempotency
// key instead of sanitising it: stripping punctuation made distinct keys such
// as "coe-ab-12" and "coeab12" collide, so one certificate overwrote another.
// Hashing keeps retries deterministic (same key -> same file) while every
// distinct key gets a distinct name. `extension` is checked against the
// allow-list, so the file always has one of the extensions the app writes.
function storedNameFor({ requestKey, sha256, extension }) {
  const ext = String(extension || '').toLowerCase();
  if (!EXTENSIONS.has(ext)) throw new Error('Unsupported file extension.');
  const source = String(requestKey || sha256 || crypto.randomBytes(16).toString('hex'));
  const stem = crypto.createHash('sha256').update(source).digest('hex').slice(0, 40);
  return `${stem}${ext}`;
}

async function saveStoredFile(kind, { bytes, extension, requestKey }) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new Error('No file content was provided.');
  }
  if (bytes.length > MAX_FILE_BYTES) {
    const error = new Error('The file is too large to store.');
    error.status = 413;
    throw error;
  }

  const dir = kindDir(kind);
  await fs.mkdir(dir, { recursive: true });

  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const storedName = storedNameFor({ requestKey, sha256, extension });
  const absolutePath = path.join(dir, storedName);

  // A retry with the same idempotency key rewrites the same file; the bytes
  // are the same document, so replacing it is safe and keeps one copy.
  await fs.writeFile(absolutePath, bytes);

  return { storedName, fileSize: bytes.length, sha256, absolutePath };
}

// Resolves a stored name to an absolute path, refusing anything that could
// escape the kind's directory (stored names are generated, but the DB value is
// still treated as untrusted input on every read).
function resolveStoredFile(kind, storedName) {
  if (!storedName) return null;

  const dir = kindDir(kind);
  const name = String(storedName);

  // Only a bare filename is valid — no separators, no traversal.
  if (name !== path.basename(name) || name.includes('..')) return null;

  const absolutePath = path.join(dir, name);
  const prefix = `${dir}${path.sep}`;
  if (!absolutePath.startsWith(prefix)) return null;

  return absolutePath;
}

async function storedFileExists(absolutePath) {
  if (!absolutePath) return false;
  try {
    const stat = await fs.stat(absolutePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function removeStoredFile(absolutePath) {
  if (!absolutePath) return;
  try {
    await fs.unlink(absolutePath);
  } catch {
    // Already gone — nothing to clean up.
  }
}

// Strict removal for destructive operations: an already-missing file is the
// only tolerated outcome; filesystem failures are surfaced to the caller.
async function removeStoredFileStrict(absolutePath) {
  if (!absolutePath) throw new Error('No file path was provided.');
  try {
    await fs.unlink(absolutePath);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENONENT')) return;
    throw err;
  }
}

module.exports = {
  STORAGE_ROOT,
  MAX_FILE_BYTES,
  storedNameFor,
  saveStoredFile,
  resolveStoredFile,
  storedFileExists,
  removeStoredFile,
  removeStoredFileStrict,
};
