const express = require('express');
const router = express.Router();

const auditHistoryController = require('../controllers/auditHistoryController');
const { requireSession } = require('../middleware/auth');

// Certificate history and export logs are audit records for employee data —
// signed-in sessions only, and every row is created server-side.
// Per-route guards (rather than router.use) so this router, mounted at /api,
// never intercepts unrelated routes such as /api/auth/login.

// These routes carry the retained document bytes (base64 JSON) after a
// certificate is generated or an export is written. They parse their own,
// larger JSON bodies; the rest of the API keeps the default 100 KB limit.
const largeJson = express.json({ limit: '60mb' });

// Certificate history
router.get('/employees/:id/certificates', requireSession, auditHistoryController.getEmployeeCertificates);
router.post('/employees/:id/certificates', requireSession, largeJson, auditHistoryController.createCertificate);
router.get('/certificates/:certificateId/file', requireSession, auditHistoryController.getCertificateFile);

// Export logs
router.get('/employees/:id/export-logs', requireSession, auditHistoryController.getEmployeeExportLogs);
router.post('/export-logs', requireSession, largeJson, auditHistoryController.createExportLog);
router.get('/export-logs/:exportLogId/file', requireSession, auditHistoryController.getExportLogFile);

module.exports = router;
