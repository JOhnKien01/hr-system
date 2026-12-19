const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { requireSession } = require('../middleware/auth');
const { createLogger } = require('../utils/logger');
const { validateBugReportPayload, buildBugReportEmail } = require('../utils/bugReportEmail');
const { sendMail } = require('../utils/mailer');

const router = express.Router();
const log = createLogger('bug_report');

// Per-user bucket: coworkers share one office IP, so key on the signed-in
// account (requireSession runs first).
const bugReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id || 'unknown'}`,
  message: { error: 'Too many bug reports sent. Please wait 15 minutes and try again.' },
});

// Attachments travel as base64 in JSON, so this route parses its own larger
// body (mounted before the global parser in app.js, like certificate files).
const largeJson = express.json({ limit: '16mb' });

function resolveAppVersion() {
  const fromEnv = String(process.env.APP_VERSION || '').trim();
  if (fromEnv) return fromEnv;
  try {
    return require('../../package.json').version || null;
  } catch {
    return null;
  }
}

router.post(
  '/bug-reports',
  requireSession,
  bugReportLimiter,
  largeJson,
  async (req, res, next) => {
    try {
      const validation = validateBugReportPayload(req.body);
      if (!validation.ok) {
        return res.status(validation.status).json({
          error: validation.error,
          fields: validation.fields,
        });
      }

      const mail = buildBugReportEmail({
        report: validation.report,
        user: req.user,
        appVersion: resolveAppVersion(),
      });

      const result = await sendMail(mail);

      if (!result.sent) {
        const message =
          result.reason === 'not_configured'
            ? 'Email is not configured on the server. Ask an administrator to set EMAIL_USER and EMAIL_APP_PASSWORD.'
            : result.reason === 'auth_failed'
              ? 'The server could not sign in to the email account. Ask an administrator to check the email settings.'
              : 'Could not send the bug report email. Please try again.';
        return res.status(503).json({ error: message });
      }

      log.info('bug_report_sent', {
        userId: req.user?.id ?? null,
        attachments: validation.report.attachments.length,
      });
      return res.json({ message: 'Bug report sent. Thank you.' });
    } catch (err) {
      return next(err);
    }
  },
);

module.exports = router;
