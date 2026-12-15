const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { loadExportSettings } = require('../utils/exportSettings');
const { resolveAuditActor } = require('../utils/auditActor');
const { logSystemEvent } = require('../utils/auditLogger');

const log = createLogger('export_settings');

const FIELDS = [
  ['serviceRecordSignatoryName', 'Service Record signatory name'],
  ['serviceRecordSignatoryPosition', 'Service Record signatory position'],
  ['leaveRecordSignatoryName', 'Leave Record signatory name'],
  ['leaveRecordSignatoryPosition', 'Leave Record signatory position'],
  ['certificateSignatoryName', 'Certificate signatory name'],
  ['certificateSignatoryPosition', 'Certificate signatory position'],
];

function validate(body) {
  const errors = {};
  for (const [key, label] of FIELDS) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim()) {
      errors[key] = `${label} is required.`;
    } else if (value.trim().length > 255) {
      errors[key] = `${label} must be 255 characters or fewer.`;
    }
  }
  return errors;
}

exports.getExportSettings = async (req, res) => {
  try {
    const settings = await loadExportSettings(pool);
    const [rows] = await pool.query(
      'SELECT updated_at, updated_by FROM export_settings WHERE id = 1'
    );
    const meta = rows[0] || {};
    res.json({
      ...settings,
      updated_at: meta.updated_at || null,
      updated_by: meta.updated_by || null,
    });
  } catch (err) {
    log.error('get_export_settings_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load export auto-fill settings.' });
  }
};

exports.updateExportSettings = async (req, res) => {
  const body = req.body || {};
  const errors = validate(body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: Object.values(errors)[0], fields: errors });
  }

  const value = (key) =>
    body[key] === undefined ? null : String(body[key]).trim();
  const actor = resolveAuditActor(req.user);
  const params = [
    value('serviceRecordSignatoryName'),
    value('serviceRecordSignatoryPosition'),
    value('leaveRecordSignatoryName'),
    value('leaveRecordSignatoryPosition'),
    value('certificateSignatoryName'),
    value('certificateSignatoryPosition'),
    actor,
  ];

  try {
    await pool.query(
      `INSERT INTO export_settings
         (id, service_record_signatory_name, service_record_signatory_position,
          leave_record_signatory_name, leave_record_signatory_position,
          certificate_signatory_name, certificate_signatory_position, updated_by)
       VALUES (1, COALESCE(?, 'AIRA TERRESSA V. BATAC'),
                  COALESCE(?, 'OIC Chief, Human Resource Management Section'),
                  COALESCE(?, 'AIRA TERRESSA V. BATAC'),
                  COALESCE(?, 'OIC Chief, Human Resource Management Section'),
                  COALESCE(?, 'CECILIO D. GALLARDO'),
                  COALESCE(?, 'Chief, Human Resources Management Section'), ?)
       ON DUPLICATE KEY UPDATE
         service_record_signatory_name = COALESCE(?, service_record_signatory_name),
         service_record_signatory_position = COALESCE(?, service_record_signatory_position),
         leave_record_signatory_name = COALESCE(?, leave_record_signatory_name),
         leave_record_signatory_position = COALESCE(?, leave_record_signatory_position),
         certificate_signatory_name = COALESCE(?, certificate_signatory_name),
         certificate_signatory_position = COALESCE(?, certificate_signatory_position),
         updated_by = ?`,
      [...params, ...params]
    );

    const settings = await loadExportSettings(pool);
    const [rows] = await pool.query(
      'SELECT updated_at, updated_by FROM export_settings WHERE id = 1'
    );
    log.info('export_settings_updated', { actor });
    await logSystemEvent({
      action: 'export auto-fill settings updated',
      description: 'Updated the signatory defaults used to prefill exports.',
      actor,
    });
    res.json({
      ...settings,
      updated_at: rows[0]?.updated_at || null,
      updated_by: rows[0]?.updated_by || null,
    });
  } catch (err) {
    log.error('update_export_settings_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not save export auto-fill settings.' });
  }
};
