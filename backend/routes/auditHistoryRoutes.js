const express = require('express');
const router = express.Router();
const { rateLimit } = require('express-rate-limit');

const auditHistoryController = require('../controllers/auditHistoryController');
const { requireSession } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// Sensitive destructive actions get their own password-attempt bucket.
const deleteCertificateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// Certificate history rows are audit records for employee data — signed-in
// sessions only, and every row is created server-side.
// Per-route guards (rather than router.use) so this router, mounted at /api,
// never intercepts unrelated routes such as /api/auth/login.

// These routes carry the retained document bytes (base64 JSON) after a
// certificate is generated. They parse their own, larger JSON bodies; the
// rest of the API keeps the default 100 KB limit.
const largeJson = express.json({ limit: '60mb' });
// The DELETE routes also carry JSON (password / DELETE confirmation) but are
// mounted BEFORE the global parser in app.js, so without their own parser
// req.body is undefined and both handlers always answer 400.
const smallJson = express.json({ limit: '100kb' });

// Certificate history
router.get('/employees/:id/certificates', requireSession, requirePermission('employees', 'certificatesView'), auditHistoryController.getEmployeeCertificates);
router.post('/employees/:id/certificates', requireSession, requirePermission('employees', 'certificatesCreate'), largeJson, auditHistoryController.createCertificate);
router.get('/certificates/:certificateId/file', requireSession, requirePermission('employees', 'certificatesView'), auditHistoryController.getCertificateFile);
router.delete('/certificates/:certificateId', requireSession, deleteCertificateLimiter, requirePermission('employees', 'certificatesDelete'), smallJson, auditHistoryController.deleteCertificate);
router.delete('/employees/:id/certificates', requireSession, deleteCertificateLimiter, requirePermission('employees', 'certificatesDelete'), smallJson, auditHistoryController.clearEmployeeCertificates);

module.exports = router;
