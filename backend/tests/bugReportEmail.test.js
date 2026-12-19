const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_BUG_REPORT_EMAILS,
  getBugReportRecipients,
  validateBugReportPayload,
  buildBugReportEmail,
} = require('../utils/bugReportEmail');

function clearEnv() {
  const saved = process.env.BUG_REPORT_EMAIL;
  delete process.env.BUG_REPORT_EMAIL;
  return saved;
}

test('bug reports default to the two hardcoded addresses', () => {
  const saved = clearEnv();
  try {
    assert.deepEqual(getBugReportRecipients(), [
      'jerickomilig@gmail.com',
      'kennken013@gmail.com',
    ]);
    assert.deepEqual(DEFAULT_BUG_REPORT_EMAILS, getBugReportRecipients());
  } finally {
    if (saved !== undefined) process.env.BUG_REPORT_EMAIL = saved;
  }
});

test('BUG_REPORT_EMAIL env can override the default addresses', () => {
  const saved = process.env.BUG_REPORT_EMAIL;
  process.env.BUG_REPORT_EMAIL = 'one@example.com, two@example.com';
  try {
    assert.deepEqual(getBugReportRecipients(), ['one@example.com', 'two@example.com']);
  } finally {
    if (saved === undefined) delete process.env.BUG_REPORT_EMAIL;
    else process.env.BUG_REPORT_EMAIL = saved;
  }
});

test('a bug report needs a subject and a description', () => {
  const missing = validateBugReportPayload({ subject: ' ', description: '' });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 400);
  assert.ok(missing.fields.subject);
  assert.ok(missing.fields.description);
});

test('allowed attachments are decoded and returned with their type', () => {
  const result = validateBugReportPayload({
    subject: 'Broken export',
    description: 'The export dialog closes.',
    attachments: [
      {
        name: 'C:\\fakepath\\screen.png',
        type: 'image/png',
        data: Buffer.from('png-bytes').toString('base64'),
      },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.report.attachments.length, 1);
  assert.equal(result.report.attachments[0].name, 'screen.png');
  assert.equal(result.report.attachments[0].type, 'image/png');
  assert.equal(result.report.attachments[0].buffer.toString(), 'png-bytes');
});

test('disallowed files, too many files and empty data are rejected', () => {
  const exe = validateBugReportPayload({
    subject: 'Bug',
    description: 'Details',
    attachments: [{ name: 'virus.exe', data: 'AAAA' }],
  });
  assert.equal(exe.ok, false);
  assert.match(exe.error, /not an allowed type/);

  const tooMany = validateBugReportPayload({
    subject: 'Bug',
    description: 'Details',
    attachments: Array.from({ length: 4 }, (_, index) => ({
      name: `${index}.txt`,
      data: Buffer.from('ok').toString('base64'),
    })),
  });
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.error, /up to 3 files/);

  const empty = validateBugReportPayload({
    subject: 'Bug',
    description: 'Details',
    attachments: [{ name: 'empty.txt', data: '' }],
  });
  assert.equal(empty.ok, false);
});

test('the email carries reporter details, reply-to and attachments', () => {
  const validation = validateBugReportPayload({
    subject: 'Export fails',
    description: 'Steps:\n1. Open export\n2. Click download',
    page: '/settings/about',
    attachments: [
      {
        name: 'error-log.txt',
        data: Buffer.from('log line').toString('base64'),
      },
    ],
  });
  assert.equal(validation.ok, true);

  const saved = clearEnv();
  try {
    const mail = buildBugReportEmail({
      report: validation.report,
      user: {
        id: 7,
        email: 'staff@example.com',
        name: 'Staff User',
        role: 'admin',
      },
      appVersion: '1.6.5',
      now: new Date('2026-12-19T02:00:00Z'),
    });

    assert.equal(mail.to, 'jerickomilig@gmail.com, kennken013@gmail.com');
    assert.equal(mail.replyTo, 'staff@example.com');
    assert.match(mail.subject, /^\[DOTr HRIS Bug\] Export fails/);
    assert.match(mail.text, /Reported by: Staff User <staff@example.com>/);
    assert.match(mail.text, /App version: 1\.6\.5/);
    assert.match(mail.text, /Page: \/settings\/about/);
    assert.match(mail.text, /Steps:/);
    assert.equal(mail.attachments.length, 1);
    assert.equal(mail.attachments[0].filename, 'error-log.txt');
    assert.equal(mail.attachments[0].content.toString(), 'log line');
  } finally {
    if (saved !== undefined) process.env.BUG_REPORT_EMAIL = saved;
  }
});
