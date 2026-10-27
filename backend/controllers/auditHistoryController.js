const crypto = require('node:crypto');

const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const {
  saveStoredFile,
  resolveStoredFile,
  storedFileExists,
  removeStoredFile,
} = require('../utils/recordFileStore');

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

const EXPORT_FORMATS = new Set(['PDF', 'XLSX', 'CSV']);

// Section labels an export may report. The frontend derives them from the
// export it actually built; anything else is dropped rather than stored.
const EXPORT_SECTIONS = new Set([
  'Personal Information',
  'Plantilla Information',
  'Employment Information',
  'Position Information',
  'Assignment Information',
  'Career / Service Information',
  'Appointment and Employment',
  'Contract Information',
  'Service Records',
  'Suspension Records',
  'Employee Roster',
  'Archived Employee Records',
  'Trashed Employee Records',
]);

const MAX_METADATA_CHARS = 8000;
const MAX_EMPLOYEES_PER_EXPORT = 5000;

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

// Resolves the employees an export actually covered. Names come from the
// database (not the request), so the audit trail can never be given a
// different identity for a known employee id.
async function resolveExportEmployees(employeeIds) {
  if (employeeIds.length === 0) return [];

  const placeholders = employeeIds.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT p.personnel_id,
            CONCAT_WS(' ',
              NULLIF(p.last_name, ''),
              NULLIF(p.first_name, ''),
              NULLIF(p.middle_name, '')
            ) AS employee_name
     FROM personnel p
     WHERE p.personnel_id IN (${placeholders})`,
    employeeIds
  );

  const byId = new Map(
    rows.map((row) => [Number(row.personnel_id), row.employee_name || `Employee #${row.personnel_id}`])
  );

  return employeeIds
    .filter((id) => byId.has(id))
    .map((id) => ({ personnelId: id, employeeName: byId.get(id) }));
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

function mapExportLog(row, employees) {
  return {
    export_log_id: row.export_log_id,
    export_type: row.export_type,
    export_format: row.export_format,
    exported_by: row.exported_by,
    exported_at: row.exported_at,
    employee_count: employees.length || row.employee_count,
    data_included: row.data_included ? String(row.data_included).split(', ').filter(Boolean) : [],
    file_name: row.file_name,
    file_size: row.file_size,
    file_retained: Boolean(row.file_retained),
    status: row.status,
    employees,
  };
}

async function certificateByRequestKey(requestKey) {
  if (!requestKey) return null;
  const [rows] = await pool.query(
    'SELECT * FROM certificate_history WHERE request_key = ? LIMIT 1',
    [requestKey]
  );
  return rows[0] || null;
}

async function exportLogByRequestKey(requestKey) {
  if (!requestKey) return null;
  const [rows] = await pool.query(
    'SELECT * FROM export_log WHERE request_key = ? LIMIT 1',
    [requestKey]
  );
  return rows[0] || null;
}

async function exportEmployeesOf(exportLogIds) {
  if (exportLogIds.length === 0) return new Map();

  const placeholders = exportLogIds.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT export_log_id, personnel_id, employee_name, plantilla_item_no
     FROM export_log_employee
     WHERE export_log_id IN (${placeholders})
     ORDER BY export_log_employee_id ASC`,
    exportLogIds
  );

  const grouped = new Map();
  rows.forEach((row) => {
    const key = Number(row.export_log_id);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push({
      employee_id: row.personnel_id,
      employee_name: row.employee_name,
      plantilla_item_no: row.plantilla_item_no,
    });
  });
  return grouped;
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
    const existing = await certificateByRequestKey(requestKey);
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
      requestKey: requestKey || reference,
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
        const duplicate = await certificateByRequestKey(requestKey);
        if (duplicate) {
          return res.json({ certificate: mapCertificate(duplicate), duplicate: true });
        }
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

// ── EXPORT LOGS ───────────────────────────────────────────────────────────

// GET /employees/:id/export-logs — every export that actually included this
// employee, newest first.
exports.getEmployeeExportLogs = async (req, res) => {
  const employeeId = positiveInt(req.params.id);
  if (!employeeId) return res.status(400).json({ error: 'Invalid employee id.' });

  try {
    const [rows] = await pool.query(
      `SELECT el.export_log_id, el.export_type, el.export_format,
              el.exported_by, el.exported_at, el.employee_count,
              el.data_included, el.file_name, el.file_size,
              el.file_retained, el.status
       FROM export_log el
       WHERE EXISTS (
         SELECT 1 FROM export_log_employee ele
         WHERE ele.export_log_id = el.export_log_id
           AND ele.personnel_id = ?
       )
       ORDER BY el.exported_at DESC, el.export_log_id DESC
       LIMIT ${LIST_LIMIT}`,
      [employeeId]
    );

    const grouped = await exportEmployeesOf(
      rows.map((row) => Number(row.export_log_id))
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      logs: rows.map((row) =>
        mapExportLog(row, grouped.get(Number(row.export_log_id)) || [])
      ),
    });
  } catch (err) {
    log.error('list_export_logs_failed', { employeeId, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the export logs.' });
  }
};

// POST /export-logs — records one successfully completed export operation.
// The file is optional but, when sent, is retained for "Download Again".
exports.createExportLog = async (req, res) => {
  const body = req.body || {};
  const exportType = cleanText(body.exportType, 100);
  const exportFormat = cleanText(body.exportFormat, 10).toUpperCase();
  const requestKey = body.requestKey ? cleanText(body.requestKey, 80) : null;

  let storedFile = null;

  try {
    if (!exportType) {
      return res.status(400).json({ error: 'The export type is required.' });
    }
    if (!EXPORT_FORMATS.has(exportFormat)) {
      return res.status(400).json({ error: 'Unsupported export format.' });
    }

    const existing = await exportLogByRequestKey(requestKey);
    if (existing) {
      const employees = (await exportEmployeesOf([Number(existing.export_log_id)]))
        .get(Number(existing.export_log_id)) || [];
      return res.json({ log: mapExportLog(existing, employees), duplicate: true });
    }

    const rawEmployees = Array.isArray(body.employees) ? body.employees : [];
    if (rawEmployees.length === 0 || rawEmployees.length > MAX_EMPLOYEES_PER_EXPORT) {
      return res.status(400).json({
        error: `An export must include between 1 and ${MAX_EMPLOYEES_PER_EXPORT} employees.`,
        code: 'INVALID_EMPLOYEES',
      });
    }

    const employeeIds = [
      ...new Set(
        rawEmployees
          .map((employee) => positiveInt(employee?.employeeId ?? employee?.employee_id))
          .filter(Boolean)
      ),
    ];
    if (employeeIds.length === 0) {
      return res.status(400).json({ error: 'No valid employee records were provided.' });
    }

    const employees = await resolveExportEmployees(employeeIds);
    if (employees.length === 0) {
      return res.status(400).json({ error: 'No matching employee records were found.' });
    }

    // The client sends the plantilla item number it displayed in the export;
    // it is a display identifier only, so it is capped and stored as-is.
    const plantillaByEmployee = new Map(
      rawEmployees
        .map((employee) => {
          const id = positiveInt(employee?.employeeId ?? employee?.employee_id);
          return id ? [id, cleanText(employee?.plantillaItemNo, 60)] : null;
        })
        .filter(Boolean)
    );

    const sections = [
      ...new Set(
        (Array.isArray(body.dataSections) ? body.dataSections : [])
          .map((section) => cleanText(section, 80))
          .filter((section) => EXPORT_SECTIONS.has(section))
      ),
    ];
    const dataIncluded = sections.join(', ').slice(0, 1000);

    const fileName = body.fileName
      ? cleanFileName(body.fileName, `export-${Date.now()}.${exportFormat.toLowerCase()}`)
      : null;

    let fileRetained = 0;
    let fileSize = null;
    let fileSha = null;

    const bytes = decodeBase64File(body.fileBase64);
    if (bytes) {
      assertFileSignature(exportFormat, bytes);

      storedFile = await saveStoredFile('exports', {
        bytes,
        extension: extensionFor(exportFormat),
        requestKey: requestKey || fileName || `export-${Date.now()}`,
      });

      fileRetained = 1;
      fileSize = storedFile.fileSize;
      fileSha = storedFile.sha256;
    } else if (body.fileRetained) {
      return res.status(400).json({
        error: 'A retained export needs its file content.',
        code: 'MISSING_FILE',
      });
    }

    const placeholders = employees.map(() => '(?, ?, ?, ?)').join(', ');
    const values = employees.flatMap((employee) => [
      employee.personnelId,
      employee.employeeName,
      plantillaByEmployee.get(employee.personnelId) || null,
    ]);

    // The log row and its employee links are written together: an export is
    // never recorded successfully without the employees it actually covered.
    const connection = await pool.getConnection();
    let insertId;
    try {
      await connection.beginTransaction();

      const [result] = await connection.query(
        `INSERT INTO export_log
           (export_type, export_format, exported_by, employee_count,
            data_included, file_name, stored_name, file_size, file_sha256,
            file_retained, status, request_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'success', ?)`,
        [
          exportType,
          exportFormat,
          actorOf(req),
          employees.length,
          dataIncluded || null,
          fileName,
          storedFile?.storedName || null,
          fileSize,
          fileSha,
          fileRetained,
          requestKey,
        ]
      );
      insertId = result.insertId;

      // The first value of every group is the log id. Rebuild the flat list
      // with it now that the insert has produced it.
      const linkValues = employees.flatMap((employee, index) => [
        insertId,
        values[index * 3],
        values[index * 3 + 1],
        values[index * 3 + 2],
      ]);

      await connection.query(
        `INSERT INTO export_log_employee
           (export_log_id, personnel_id, employee_name, plantilla_item_no)
         VALUES ${placeholders}`,
        linkValues
      );

      await connection.commit();
    } catch (insertError) {
      await connection.rollback().catch(() => {});

      if (insertError && insertError.code === 'ER_DUP_ENTRY' && requestKey) {
        const duplicate = await exportLogByRequestKey(requestKey);
        if (duplicate) {
          const duplicateEmployees =
            (await exportEmployeesOf([Number(duplicate.export_log_id)]))
              .get(Number(duplicate.export_log_id)) || [];
          return res.json({
            log: mapExportLog(duplicate, duplicateEmployees),
            duplicate: true,
          });
        }
      }
      throw insertError;
    } finally {
      connection.release();
    }

    const [rows] = await pool.query(
      'SELECT * FROM export_log WHERE export_log_id = ?',
      [insertId]
    );
    const employeeRows =
      (await exportEmployeesOf([Number(insertId)])).get(Number(insertId)) || [];

    log.info('export_log_recorded', {
      exportLogId: insertId,
      exportType,
      exportFormat,
      employeeCount: employees.length,
    });

    res.status(201).json({ log: mapExportLog(rows[0], employeeRows) });
  } catch (err) {
    // The transaction leaves no log row behind on failure, so the file is an
    // orphan and must not be kept.
    if (storedFile) {
      await removeStoredFile(storedFile.absolutePath);
    }
    log.error('create_export_log_failed', {
      exportType,
      exportFormat,
      error: formatError(err),
    });

    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not save the export log.' });
  }
};

// GET /export-logs/:exportLogId/file — the retained file of one export.
exports.getExportLogFile = async (req, res) => {
  const exportLogId = positiveInt(req.params.exportLogId);
  if (!exportLogId) return res.status(400).json({ error: 'Invalid export log id.' });

  try {
    const [rows] = await pool.query(
      `SELECT stored_name, file_name, export_format, file_retained, status
       FROM export_log
       WHERE export_log_id = ?`,
      [exportLogId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Export log not found.' });
    }

    const row = rows[0];
    if (!row.file_retained || !row.stored_name) {
      return res.status(404).json({
        error: 'The original file was not retained for this export.',
        code: 'FILE_NOT_RETAINED',
      });
    }
    if (row.status !== 'success') {
      return res.status(409).json({
        error: 'This export operation did not complete successfully.',
        code: 'EXPORT_NOT_SUCCESSFUL',
      });
    }

    return await serveStoredFile(res, {
      kind: 'exports',
      storedName: row.stored_name,
      fileName: row.file_name,
      format: row.export_format,
      disposition: req.query.disposition,
    });
  } catch (err) {
    log.error('serve_export_file_failed', { exportLogId, error: formatError(err) });
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Could not retrieve the export file.' });
  }
};
