const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const {
  saveStoredFile,
  resolveStoredFile,
  storedFileExists,
  removeStoredFile,
  removeStoredFileStrict,
} = require('../utils/recordFileStore');
const { rejectActiveSuspension } = require('../utils/suspensionGuard');

const log = createLogger('audit-history');

// One recent window per employee: the audit tabs search/filter/paginate on
// the client, the same way the History page consumes its own bounded feed.
const LIST_LIMIT = 500;

// Certificate types the generation flows can produce. The prefix becomes the
// first part of the server-generated reference number.
const CERTIFICATE_TYPES = {
  'Certificate of Employment': 'COE',
  'Certificate of Service': 'COS',
};

const MAX_METADATA_CHARS = 8000;

// ── Helpers ───────────────────────────────────────────────────────────────

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

// Audit identity comes from the session, never from a request header, so a
// caller cannot attribute a certificate or export to somebody else.
function actorOf(req) {
  const user = req.user || {};
  const name =
    user.name ||
    [user.first_name, user.last_name].filter(Boolean).join(' ') ||
    user.email ||
    'System';
  return String(name).slice(0, 150);
}

function positiveInt(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function cleanText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanFileName(value, fallback) {
  const name = String(value || '')
    .replace(/[\\/:*?"<>|\r\n]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return name || fallback;
}

function decodeBase64File(value) {
  if (typeof value !== 'string' || !value.trim()) return null;

  const payload = value
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/\s+/g, '');

  if (!payload || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) {
    throw httpError(400, 'The file content is not valid base64.', 'INVALID_FILE');
  }

  let bytes;
  try {
    bytes = Buffer.from(payload, 'base64');
  } catch {
    throw httpError(400, 'The file content is not valid base64.', 'INVALID_FILE');
  }

  if (!bytes.length) {
    throw httpError(400, 'The file content is empty.', 'INVALID_FILE');
  }
  return bytes;
}

// A file is only accepted when its own bytes match the format it claims — the
// stored audit copy is then provably the document, not an arbitrary upload.
function assertFileSignature(format, bytes) {
  if (format === 'PDF' && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw httpError(400, 'The uploaded file is not a valid PDF.', 'INVALID_FILE');
  }
  if (format === 'XLSX' && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    throw httpError(400, 'The uploaded file is not a valid XLSX workbook.', 'INVALID_FILE');
  }
}

function extensionFor(format) {
  if (format === 'PDF') return '.pdf';
  if (format === 'XLSX') return '.xlsx';
  return '.csv';
}

function parseMetadata(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw httpError(400, 'Certificate details must be an object.', 'INVALID_METADATA');
  }

  const clean = {};
  Object.entries(value).forEach(([key, raw]) => {
    // Only flat display values are stored — never nested payloads, tokens or
    // credentials. Every value is a short string.
    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
      const text = cleanText(raw, 255);
      if (text) clean[cleanText(key, 40)] = text;
    }
  });

  const json = JSON.stringify(clean);
  if (Buffer.byteLength(json, 'utf8') > MAX_METADATA_CHARS) {
    throw httpError(400, 'The certificate details are too large.', 'INVALID_METADATA');
  }
  return clean;
}

function readMetadata(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function referenceNumber(prefix) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type) => parts.find((item) => item.type === type)?.value || '';
  const day = `${part('year')}${part('month')}${part('day')}`;

  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${day}-${suffix}`;
}

async function employeeNameOf(employeeId) {
  const [rows] = await pool.query(
    `SELECT personnel_id,
            CONCAT_WS(' ',
              NULLIF(last_name, ''),
              NULLIF(first_name, ''),
              NULLIF(middle_name, '')
            ) AS employee_name
     FROM personnel
     WHERE personnel_id = ?`,
    [employeeId]
  );
  return rows[0] || null;
}

function mapCertificate(row) {
  return {
    certificate_id: row.certificate_id,
    personnel_id: row.personnel_id,
    employee_name: row.employee_name,
    certificate_type: row.certificate_type,
    reference_number: row.reference_number,
    generated_by: row.generated_by,
    generated_at: row.generated_at,
    file_format: row.file_format,
    file_name: row.file_name,
    file_size: row.file_size,
    file_retained: true,
    metadata: readMetadata(row.metadata),
  };
}

// Idempotency is scoped to the employee: a key replayed against a different
// employee must never return that employee's certificate (name + metadata).
// The DB's UNIQUE(request_key) stays global, so a cross-employee replay is
// answered as a conflict instead.
async function certificateByRequestKey(requestKey, personnelId) {
  if (!requestKey) return null;
  const [rows] = await pool.query(
    'SELECT * FROM certificate_history WHERE request_key = ? AND personnel_id = ? LIMIT 1',
    [requestKey, personnelId]
  );
  return rows[0] || null;
}

async function serveStoredFile(res, { kind, storedName, fileName, format, disposition = 'attachment' }) {
  const absolutePath = resolveStoredFile(kind, storedName);
  const available = await storedFileExists(absolutePath);

  if (!available) {
    throw httpError(
      404,
      'The stored file is no longer available. The audit record is kept, but its file was not retained.',
      'FILE_UNAVAILABLE'
    );
  }

  res.setHeader('Cache-Control', 'no-store');
  const downloadName = cleanFileName(fileName, `record${extensionFor(format)}`);
  const inline = String(disposition).toLowerCase() === 'inline';

  if (inline) {
    const safeAscii = downloadName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
    );
    res.type(format === 'PDF' ? 'application/pdf' : 'application/octet-stream');
    return res.sendFile(absolutePath);
  }

  return res.download(absolutePath, downloadName);
}

// ── CERTIFICATE HISTORY ───────────────────────────────────────────────────

// GET /employees/:id/certificates — the employee's certificate ledger,
// newest first.
exports.getEmployeeCertificates = async (req, res) => {
  const employeeId = positiveInt(req.params.id);
  if (!employeeId) return res.status(400).json({ error: 'Invalid employee id.' });

  try {
    const [rows] = await pool.query(
      `SELECT certificate_id, personnel_id, employee_name, certificate_type,
              reference_number, generated_by, generated_at, file_format,
              file_name, file_size, metadata
       FROM certificate_history
       WHERE personnel_id = ?
       ORDER BY generated_at DESC, certificate_id DESC
       LIMIT ${LIST_LIMIT}`,
      [employeeId]
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({ certificates: rows.map(mapCertificate) });
  } catch (err) {
    log.error('list_certificate_history_failed', { employeeId, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the certificate history.' });
  }
};

// POST /employees/:id/certificates — stores the exact generated PDF and
// creates its history row. A duplicate idempotency key returns the original
// record instead of creating a second one.
exports.createCertificate = async (req, res) => {
  const employeeId = positiveInt(req.params.id);
  if (!employeeId) return res.status(400).json({ error: 'Invalid employee id.' });

  const body = req.body || {};
  const certificateType = cleanText(body.certificateType, 60);
  const typePrefix = CERTIFICATE_TYPES[certificateType];

  if (!typePrefix) {
    return res.status(400).json({
      error: 'Unknown certificate type.',
      code: 'INVALID_CERTIFICATE_TYPE',
    });
  }

  const fileFormat = 'PDF';
  const requestKey = body.requestKey ? cleanText(body.requestKey, 80) : null;

  let storedFile = null;
  let recordCreated = false;

  try {
    if (await rejectActiveSuspension(res, employeeId)) return;

    const existing = await certificateByRequestKey(requestKey, employeeId);
    if (existing) {
      return res.json({ certificate: mapCertificate(existing), duplicate: true });
    }

    const employee = await employeeNameOf(employeeId);
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found.' });
    }

    const bytes = decodeBase64File(body.fileBase64);
    if (!bytes) {
      return res.status(400).json({ error: 'The certificate file is required.' });
    }
    assertFileSignature(fileFormat, bytes);

    const metadata = parseMetadata(body.metadata);
    const fileName = cleanFileName(
      body.fileName,
      `${typePrefix}-${employeeId}.pdf`
    );
    const reference = referenceNumber(typePrefix);
    const generatedBy = actorOf(req);

    storedFile = await saveStoredFile('certificates', {
      bytes,
      extension: extensionFor(fileFormat),
      // Namespace the filename by employee so a key reused for another
      // employee can never overwrite this employee's stored document.
      requestKey: `${employeeId}:${requestKey || reference}`,
    });

    let result;
    try {
      [result] = await pool.query(
        `INSERT INTO certificate_history
           (personnel_id, employee_name, certificate_type, reference_number,
            generated_by, file_format, file_name, stored_name, file_size,
            file_sha256, request_key, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          employeeId,
          cleanText(employee.employee_name || `Employee #${employeeId}`, 200),
          certificateType,
          reference,
          generatedBy,
          fileFormat,
          fileName,
          storedFile.storedName,
          storedFile.fileSize,
          storedFile.sha256,
          requestKey,
          metadata ? JSON.stringify(metadata) : null,
        ]
      );
    } catch (insertError) {
      // Two identical requests racing: the unique request key means the first
      // one already stored the record (and the same file). Return it.
      if (insertError && insertError.code === 'ER_DUP_ENTRY' && requestKey) {
        const duplicate = await certificateByRequestKey(requestKey, employeeId);
        if (duplicate) {
          return res.json({ certificate: mapCertificate(duplicate), duplicate: true });
        }
        // The key exists for a DIFFERENT employee. Never fall back to that
        // row: answer a conflict and let the outer catch clean up this file.
        throw httpError(409, 'This request key is already in use. Try again.', 'REQUEST_KEY_CONFLICT');
      }
      throw insertError;
    }

    recordCreated = true;

    const [rows] = await pool.query(
      'SELECT * FROM certificate_history WHERE certificate_id = ?',
      [result.insertId]
    );

    log.info('certificate_recorded', {
      certificateId: result.insertId,
      employeeId,
      certificateType,
    });

    res.status(201).json({ certificate: mapCertificate(rows[0]) });
  } catch (err) {
    // A failed insert must not leave an orphan file behind.
    if (storedFile && !recordCreated) {
      await removeStoredFile(storedFile.absolutePath);
    }
    log.error('create_certificate_failed', {
      employeeId,
      certificateType,
      error: formatError(err),
    });

    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not save the certificate history.' });
  }
};

// The confirmation password is checked against the signed-in session user's
// bcrypt hash before any row (or stored file) is touched. A missing row or an
// incorrect password must never delete anything.
async function verifySessionPassword(req) {
  const password = String(req.body?.password || '');
  if (!password) {
    const error = new Error('The current password is required.');
    error.status = 400;
    throw error;
  }
  if (!req.user.password_hash) {
    const error = new Error('This account has no password set.');
    error.status = 400;
    throw error;
  }
  const matches = await bcrypt.compare(password, req.user.password_hash);
  if (!matches) {
    const error = new Error('Incorrect password.');
    error.status = 401;
    error.code = 'INCORRECT_PASSWORD';
    throw error;
  }
}

// DELETE /certificates/:certificateId — permanently removes one certificate
// history row and its stored PDF, after the signed-in user confirms with their
// current password. The file is removed before the row, and the row deletion
// plus its minimal audit event commit in one transaction.
exports.deleteCertificate = async (req, res) => {
  const certificateId = positiveInt(req.params.certificateId);
  if (!certificateId) return res.status(400).json({ error: 'Invalid certificate id.' });

  try {
    await verifySessionPassword(req);

    const [rows] = await pool.query(
      'SELECT * FROM certificate_history WHERE certificate_id = ?',
      [certificateId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Certificate record not found.' });
    }

    const row = rows[0];
    const storedFile = resolveStoredFile('certificates', row.stored_name);
    if (!storedFile) {
      throw httpError(500, 'Could not resolve the stored certificate file.', 'FILE_UNRESOLVABLE');
    }
    // Delete the ROW first, then the file. The old order unlinked the PDF
    // before the transaction, so a failed delete/commit left the history row
    // pointing at a document that no longer existed. This way the worst case
    // is an unreachable orphan file, never a lost document.
    const actor = String(req.user?.email || actorOf(req)).slice(0, 150);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        'DELETE FROM certificate_history WHERE certificate_id = ?',
        [certificateId]
      );
      await connection.query(
        'INSERT INTO system_log (performed_by, action, description) VALUES (?, ?, ?)',
        [actor, 'certificate_deleted', `Certificate ${row.reference_number} deleted`]
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    // The row is gone; an unlink failure only leaves an unreachable orphan.
    try {
      await removeStoredFileStrict(storedFile);
    } catch (fileErr) {
      log.warn('certificate_file_cleanup_failed', { certificateId, error: formatError(fileErr) });
    }

    log.info('certificate_deleted', { certificateId, actor });
    return res.json({ message: 'Certificate history record deleted.' });
  } catch (err) {
    log.error('delete_certificate_failed', { certificateId, error: formatError(err) });
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not delete the certificate history record.' });
  }
};

// DELETE /employees/:id/certificates — permanently clears every certificate
// history row for one employee. The typed word confirms intent; the current
// password proves it is the account holder (same rule as deleting one row),
// so a stolen session cookie cannot wipe the employee's entire ledger.
exports.clearEmployeeCertificates = async (req, res) => {
  const employeeId = positiveInt(req.params.id);
  if (!employeeId) return res.status(400).json({ error: 'Invalid employee id.' });

  const confirmation = String(req.body?.confirmation || '');
  if (confirmation.trim().toUpperCase() !== 'DELETE') {
    return res.status(400).json({ error: 'Type DELETE to confirm clearing the certificate history.' });
  }

  try {
    await verifySessionPassword(req);

    const [rows] = await pool.query(
      `SELECT certificate_id, stored_name FROM certificate_history
       WHERE personnel_id = ?`,
      [employeeId]
    );

    // Resolve the files now; remove them only AFTER the rows commit. Deleting
    // files inside the transaction meant a rollback restored the rows while
    // their documents were already gone.
    const storedFiles = rows
      .map((row) => resolveStoredFile('certificates', row.stored_name))
      .filter(Boolean);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        'DELETE FROM certificate_history WHERE personnel_id = ?',
        [employeeId]
      );
      await connection.query(
        'INSERT INTO system_log (performed_by, action, description) VALUES (?, ?, ?)',
        [String(actorOf(req)).slice(0, 150), 'certificate_history_cleared', `Cleared certificate history for employee #${employeeId}`]
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    let fileCleanupFailures = 0;
    for (const storedFile of storedFiles) {
      try {
        await removeStoredFileStrict(storedFile);
      } catch (fileErr) {
        fileCleanupFailures += 1;
        log.warn('certificate_file_cleanup_failed', { employeeId, error: formatError(fileErr) });
      }
    }

    log.info('clear_certificate_history', {
      employeeId,
      cleared: rows.length,
      filesRemoved: storedFiles.length - fileCleanupFailures,
      fileCleanupFailures,
    });
    return res.json({ message: 'Certificate history cleared.', cleared: rows.length });
  } catch (err) {
    log.error('clear_certificate_history_failed', { employeeId, error: formatError(err) });
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not clear the certificate history.' });
  }
};

// GET /certificates/:certificateId/file — the exact stored certificate.
// `?disposition=inline` serves it for the in-app PDF preview.
exports.getCertificateFile = async (req, res) => {
  const certificateId = positiveInt(req.params.certificateId);
  if (!certificateId) return res.status(400).json({ error: 'Invalid certificate id.' });

  try {
    const [rows] = await pool.query(
      `SELECT stored_name, file_name, file_format
       FROM certificate_history
       WHERE certificate_id = ?`,
      [certificateId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Certificate record not found.' });
    }

    const row = rows[0];
    return await serveStoredFile(res, {
      kind: 'certificates',
      storedName: row.stored_name,
      fileName: row.file_name,
      format: row.file_format,
      disposition: req.query.disposition,
    });
  } catch (err) {
    log.error('serve_certificate_file_failed', { certificateId, error: formatError(err) });
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not retrieve the certificate file.' });
  }
};
