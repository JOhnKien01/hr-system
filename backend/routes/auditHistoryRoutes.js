const express = require('express');
const router = express.Router();

const auditHistoryController = require('../controllers/auditHistoryController');
const { requireSession } = require('../middleware/auth');

// Certificate history and export logs are audit records for employee data —
// signed-in sessions only, and every row is created server-side.
router.use(requireSession);

// These routes carry the retained document bytes (base64 JSON) after a
// certificate is generated or an export is written. They parse their own,
// larger JSON bodies; the rest of the API keeps the default 100 KB limit.
// Scoped to the two write paths so no other request enters this parser.
const largeJson = express.json({ limit: '60mb' });
router.use('/employees/:id/certificates', largeJson);
router.use('/export-logs', largeJson);

// Certificate history
router.get('/employees/:id/certificates', auditHistoryController.getEmployeeCertificates);
router.post('/employees/:id/certificates', auditHistoryController.createCertificate);
router.get('/certificates/:certificateId/file', auditHistoryController.getCertificateFile);

// Export logs
router.get('/employees/:id/export-logs', auditHistoryController.getEmployeeExportLogs);
router.post('/export-logs', auditHistoryController.createExportLog);
router.get('/export-logs/:exportLogId/file', auditHistoryController.getExportLogFile);

module.exports = router;
