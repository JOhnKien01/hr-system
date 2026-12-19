const path = require('node:path');

// Bug reports go to these two inboxes. To change them later, edit this list.
// A deployment can override them without a rebuild by setting
// BUG_REPORT_EMAIL in its env file (comma-separated addresses).
const DEFAULT_BUG_REPORT_EMAILS = [
  'jerickomilig@gmail.com',
  'kennken013@gmail.com',
];

const MAX_SUBJECT_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_PAGE_LENGTH = 500;
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;

const ALLOWED_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getBugReportRecipients() {
  const configured = String(process.env.BUG_REPORT_EMAIL || '')
    .split(/[,;]/)
    .map((value) => value.trim())
    .filter((value) => EMAIL_PATTERN.test(value));
  return configured.length ? configured : [...DEFAULT_BUG_REPORT_EMAILS];
}

function text(value, max) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

function multiLineText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function cleanFileName(value) {
  const base = String(value ?? '')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 120);
  return base || 'attachment';
}

function fileExtension(name) {
  const ext = path.extname(String(name || '')).replace('.', '').toLowerCase();
  return ext;
}

function validateAttachments(rawAttachments) {
  if (rawAttachments == null) return { ok: true, attachments: [] };
  if (!Array.isArray(rawAttachments)) {
    return { ok: false, error: 'Attachments must be a list of files.' };
  }
  if (rawAttachments.length > MAX_ATTACHMENTS) {
    return { ok: false, error: `You can attach up to ${MAX_ATTACHMENTS} files.` };
  }

  const attachments = [];
  let totalBytes = 0;

  for (let index = 0; index < rawAttachments.length; index += 1) {
    const raw = rawAttachments[index] || {};
    const name = cleanFileName(raw.name);
    const ext = fileExtension(name);
    const type = ALLOWED_TYPES[ext];

    if (!type) {
      return {
        ok: false,
        error: `File "${name}" is not an allowed type. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, LOG, CSV, DOC, DOCX, XLSX.`,
      };
    }

    let data = String(raw.data || '').trim();
    const comma = data.indexOf(',');
    if (data.startsWith('data:') && comma !== -1) {
      data = data.slice(comma + 1);
    }
    if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
      return { ok: false, error: `File "${name}" is empty or not valid file data.` };
    }

    const buffer = Buffer.from(data, 'base64');
    if (buffer.length === 0) {
      return { ok: false, error: `File "${name}" is empty.` };
    }
    if (buffer.length > MAX_FILE_BYTES) {
      return {
        ok: false,
        error: `File "${name}" is larger than 5 MB.`,
      };
    }

    totalBytes += buffer.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      return { ok: false, error: 'The attachments are larger than the 10 MB total limit.' };
    }

    attachments.push({ name, type, buffer });
  }

  return { ok: true, attachments };
}

function validateBugReportPayload(body) {
  const source = body || {};
  const subject = text(source.subject, MAX_SUBJECT_LENGTH);
  const description = multiLineText(source.description, MAX_DESCRIPTION_LENGTH);
  const page = text(source.page, MAX_PAGE_LENGTH);

  const fields = {};
  if (!subject) fields.subject = 'Subject is required.';
  if (!description) fields.description = 'Description is required.';

  if (Object.keys(fields).length > 0) {
    return {
      ok: false,
      status: 400,
      error: 'Please fill in the required fields.',
      fields,
    };
  }

  const attachmentResult = validateAttachments(source.attachments);
  if (!attachmentResult.ok) {
    return {
      ok: false,
      status: 400,
      error: attachmentResult.error,
      fields: { attachments: attachmentResult.error },
    };
  }

  return {
    ok: true,
    report: {
      subject,
      description,
      page,
      attachments: attachmentResult.attachments,
    },
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function reporterName(user) {
  const composed = [user?.first_name, user?.middle_name, user?.last_name]
    .filter((part) => String(part || '').trim())
    .join(' ');
  return String(user?.name || composed || user?.email || 'Unknown user').trim();
}

function buildBugReportEmail({ report, user, appVersion, now = new Date() }) {
  const recipients = getBugReportRecipients();
  const name = reporterName(user);
  const email = String(user?.email || '').trim();
  const role = String(user?.role || '').trim();
  const version = String(appVersion || '').trim() || 'Unknown';
  const when = now.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const subject = `[DOTr HRIS Bug] ${report.subject}`.slice(0, 200);

  const lines = [
    'A bug report was sent from DOTr HRIS.',
    '',
    `Subject: ${report.subject}`,
    `Reported by: ${name}${email ? ` <${email}>` : ''}`,
    role ? `Role: ${role}` : null,
    `App version: ${version}`,
    `Page: ${report.page || 'Not provided'}`,
    `Date/time: ${when}`,
    '',
    'Description:',
    report.description,
    '',
    `Attachments: ${report.attachments.length ? report.attachments.map((file) => file.name).join(', ') : 'None'}`,
  ].filter((line) => line !== null);

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:20px;">
      <h2 style="color:#1a3a6b;margin:0 0 12px;">DOTr HRIS Bug Report</h2>
      <p style="margin:0 0 12px;"><strong>${escapeHtml(report.subject)}</strong></p>
      <table style="border-collapse:collapse;width:100%;font-size:14px;margin-bottom:14px;">
        <tr><td style="padding:4px 8px 4px 0;color:#555;">Reported by</td><td>${escapeHtml(name)}${email ? ` &lt;${escapeHtml(email)}&gt;` : ''}</td></tr>
        ${role ? `<tr><td style="padding:4px 8px 4px 0;color:#555;">Role</td><td>${escapeHtml(role)}</td></tr>` : ''}
        <tr><td style="padding:4px 8px 4px 0;color:#555;">App version</td><td>${escapeHtml(version)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;color:#555;">Page</td><td>${escapeHtml(report.page || 'Not provided')}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;color:#555;">Date/time</td><td>${escapeHtml(when)}</td></tr>
      </table>
      <div style="padding:12px;background:#f4f6fa;border-radius:8px;white-space:pre-wrap;">${escapeHtml(report.description)}</div>
      <p style="font-size:12px;color:#666;margin-top:14px;">Attachments: ${report.attachments.length ? escapeHtml(report.attachments.map((file) => file.name).join(', ')) : 'None'}</p>
    </div>
  `;

  return {
    to: recipients.join(', '),
    replyTo: EMAIL_PATTERN.test(email) ? email : undefined,
    subject,
    text: lines.join('\n'),
    html,
    attachments: report.attachments.map((file) => ({
      filename: file.name,
      contentType: file.type,
      content: file.buffer,
    })),
  };
}

module.exports = {
  DEFAULT_BUG_REPORT_EMAILS,
  MAX_ATTACHMENTS,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  getBugReportRecipients,
  validateBugReportPayload,
  buildBugReportEmail,
};
