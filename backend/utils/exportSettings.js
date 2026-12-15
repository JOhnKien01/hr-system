const pool = require('../config/db').pool;

const DEFAULTS = {
  serviceRecordSignatoryName: 'AIRA TERRESSA V. BATAC',
  serviceRecordSignatoryPosition: 'OIC Chief, Human Resource Management Section',
  leaveRecordSignatoryName: 'AIRA TERRESSA V. BATAC',
  leaveRecordSignatoryPosition: 'OIC Chief, Human Resource Management Section',
  certificateSignatoryName: 'CECILIO D. GALLARDO',
  certificateSignatoryPosition: 'Chief, Human Resources Management Section',
};

// Shared loader for the auto-filled export signatories. Any failure (table
// missing, transient DB error) falls back to the shipped defaults so exports
// keep working.
async function loadExportSettings(db = pool) {
  try {
    const [rows] = await db.query(
      `SELECT service_record_signatory_name, service_record_signatory_position,
              leave_record_signatory_name, leave_record_signatory_position,
              certificate_signatory_name, certificate_signatory_position
         FROM export_settings WHERE id = 1`
    );
    if (!rows.length) return { ...DEFAULTS };
    const r = rows[0];
    return {
      serviceRecordSignatoryName: r.service_record_signatory_name || DEFAULTS.serviceRecordSignatoryName,
      serviceRecordSignatoryPosition:
        r.service_record_signatory_position || DEFAULTS.serviceRecordSignatoryPosition,
      leaveRecordSignatoryName: r.leave_record_signatory_name || DEFAULTS.leaveRecordSignatoryName,
      leaveRecordSignatoryPosition:
        r.leave_record_signatory_position || DEFAULTS.leaveRecordSignatoryPosition,
      certificateSignatoryName: r.certificate_signatory_name || DEFAULTS.certificateSignatoryName,
      certificateSignatoryPosition:
        r.certificate_signatory_position || DEFAULTS.certificateSignatoryPosition,
    };
  } catch (err) {
    return { ...DEFAULTS };
  }
}

module.exports = { loadExportSettings, DEFAULTS };
