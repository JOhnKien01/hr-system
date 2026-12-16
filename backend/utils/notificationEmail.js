// utils/notificationEmail.js
//
// Emails the automatic HR notification digests (birthdays, contract ended,
// contract expiration, suspension ended, retirement archiving) to the office.
//
// The in-app Notification Center stays the source of truth: a job creates the
// `notifications` row first and only then calls this module. Delivery is
// best-effort and NEVER throws — a broken SMTP setup or an unreachable mail
// server must not fail a maintenance sweep — and it returns a small result so
// the caller can record `summary.emailed`.
//
// Recipients: NOTIFICATION_EMAIL_RECIPIENTS (comma/semicolon/whitespace
// separated) when set, otherwise every active account's email — the same
// audience as the in-app fan-out in notificationService.createNotification.
// An empty list sends nothing and reports `no_recipients`.
//
// Dependency injection: pass `mailer` ({ isConfigured, sendMail }) in tests or
// scripts; production uses utils/mailer.js.

const { pool } = require('../config/db');
const { sendMail, isConfigured } = require('./mailer');
const { createLogger, formatError } = require('./logger');

const log = createLogger('notification-email');

const APP_NAME = 'DOTr HRIS';
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// DATE columns come back as a JS Date at local midnight (or as an ISO string
// from a DATE_FORMAT query). Render the calendar day only, without shifting it
// through UTC.
function dateOnly(value) {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
  return match ? match[1] : String(value);
}

// Splits a configured list, keeps only address-shaped entries and drops
// case-insensitive duplicates while preserving the first spelling.
function parseRecipients(value) {
  const seen = new Set();
  return String(value ?? '')
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .filter((entry) => EMAIL_RE.test(entry))
    .filter((entry) => {
      const key = entry.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

// A user can opt out of the email digests from their account settings. The
// preference lives in the users.preferences JSON column (emailNotifications).
// Missing or unreadable preferences default to "enabled", so existing accounts
// keep receiving mail until they opt out.
function emailNotificationsEnabled(prefs) {
  let parsed = prefs;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch { parsed = null; }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
      Object.prototype.hasOwnProperty.call(parsed, 'emailNotifications')) {
    const value = parsed.emailNotifications;
    return value !== false && value !== 0 && value !== 'false' && value !== '0';
  }
  return true;
}

async function loadActiveAccountRecipients(db = pool) {
  const [rows] = await db.query(
    `SELECT email, preferences FROM users
      WHERE status = 'active' AND email IS NOT NULL AND email <> ''
      ORDER BY id`
  );
  if (!Array.isArray(rows)) return [];
  const emails = rows
    .filter((row) => emailNotificationsEnabled(row.preferences))
    .map((row) => row.email);
  return parseRecipients(emails.join(','));
}

// Configured list wins; otherwise mirror the in-app fan-out (active accounts).
async function resolveRecipients({ db = pool } = {}) {
  const configured = parseRecipients(process.env.NOTIFICATION_EMAIL_RECIPIENTS);
  if (configured.length > 0) return configured;
  return loadActiveAccountRecipients(db);
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (typeof item === 'string'
      ? { name: item.trim(), detail: '' }
      : {
        name: String(item?.name ?? '').trim(),
        detail: String(item?.detail ?? '').trim(),
      }))
    .filter((item) => item.name);
}

function buildNotificationEmail({ title, intro = '', items = [] } = {}) {
  const subject = `[${APP_NAME}] ${title}`;
  const list = normalizeItems(items);

  const textLines = [
    title,
    '',
    intro,
  ];
  if (list.length > 0) {
    textLines.push('');
    for (const item of list) {
      textLines.push(item.detail ? `- ${item.name} — ${item.detail}` : `- ${item.name}`);
    }
  }
  textLines.push('', 'Open the Notification Center in the HRIS to review this record.');

  const listHtml = list.length === 0
    ? ''
    : `<ul style="margin:0 0 16px;padding-left:20px;">${list
      .map((item) => `<li>${escapeHtml(item.name)}${item.detail ? ` — ${escapeHtml(item.detail)}` : ''}</li>`)
      .join('')}</ul>`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;">
      <h2 style="color:#1a3a6b;margin:0 0 8px;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 16px;">${escapeHtml(intro)}</p>
      ${listHtml}
      <p style="color:#666;font-size:12px;margin:0;">Automatic message from ${APP_NAME}. Open the Notification Center to review this record.</p>
    </div>
  `;

  return { subject, text: textLines.join('\n'), html };
}

async function sendNotificationEmail({
  title,
  intro = '',
  items = [],
  db = pool,
  mailer = null,
  logger = log,
} = {}) {
  const transport = mailer || { sendMail, isConfigured };

  // An automated test process must never reach a real mailbox, even when the
  // developer's env file holds working SMTP credentials. Tests inject their own
  // `mailer` (which bypasses this guard) and assert on what it captured.
  if (!mailer && process.env.NODE_TEST_CONTEXT) {
    logger.debug('notification_email_skipped_test_process', { title });
    return { sent: false, reason: 'test_process' };
  }

  // Nothing to report: a digest with no records is not a notification. This is
  // the module-level counterpart of every job's own "no rows found" early
  // return, so a future caller cannot mail an empty reminder.
  if (normalizeItems(items).length === 0) {
    logger.debug('notification_email_skipped_empty', { title });
    return { sent: false, reason: 'no_items' };
  }

  if (typeof transport.isConfigured === 'function' && !transport.isConfigured()) {
    logger.warn('notification_email_not_configured', { title });
    return { sent: false, reason: 'not_configured' };
  }

  let recipients;
  try {
    recipients = await resolveRecipients({ db });
  } catch (err) {
    logger.error('notification_email_recipients_failed', {
      error: formatError(err),
      title,
    });
    return { sent: false, reason: 'recipients_failed' };
  }

  if (!Array.isArray(recipients) || recipients.length === 0) {
    logger.warn('notification_email_no_recipients', { title });
    return { sent: false, reason: 'no_recipients' };
  }

  const { subject, text, html } = buildNotificationEmail({ title, intro, items });

  try {
    const result = await transport.sendMail({
      to: recipients.join(', '),
      subject,
      text,
      html,
    });
    // utils/mailer.sendMail reports a failed attempt instead of throwing.
    if (result && result.sent === false) {
      logger.warn('notification_email_skipped', {
        title,
        reason: result.reason || 'not_sent',
      });
      return { sent: false, reason: result.reason || 'not_sent' };
    }
    logger.info('notification_email_sent', {
      title,
      recipients: recipients.length,
    });
    return { sent: true, recipients: recipients.length };
  } catch (err) {
    logger.error('notification_email_failed', {
      error: formatError(err),
      title,
    });
    return { sent: false, reason: 'send_failed' };
  }
}

module.exports = {
  dateOnly,
  parseRecipients,
  resolveRecipients,
  buildNotificationEmail,
  sendNotificationEmail,
};
