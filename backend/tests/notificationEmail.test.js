const assert = require('node:assert/strict');
const test = require('node:test');

const {
  dateOnly,
  parseRecipients,
  buildNotificationEmail,
  sendNotificationEmail,
} = require('../utils/notificationEmail');
const { processBirthdayReminders } = require('../utils/birthdayNotificationJob');

const silentLogger = { error() {}, warn() {}, info() {}, debug() {} };

function withRecipientEnv(value, t) {
  const previous = process.env.NOTIFICATION_EMAIL_RECIPIENTS;
  if (value === undefined) delete process.env.NOTIFICATION_EMAIL_RECIPIENTS;
  else process.env.NOTIFICATION_EMAIL_RECIPIENTS = value;
  t.after(() => {
    if (previous === undefined) delete process.env.NOTIFICATION_EMAIL_RECIPIENTS;
    else process.env.NOTIFICATION_EMAIL_RECIPIENTS = previous;
  });
}

test('parseRecipients keeps address-shaped entries only, once each', () => {
  assert.deepEqual(
    parseRecipients(' hr@dotr.gov.ph, HR@dotr.gov.ph; ops@dotr.gov.ph  not-an-email '),
    ['hr@dotr.gov.ph', 'ops@dotr.gov.ph']
  );
  assert.deepEqual(parseRecipients(''), []);
  assert.deepEqual(parseRecipients(undefined), []);
});

test('dateOnly renders the calendar day without shifting through UTC', () => {
  assert.equal(dateOnly('2026-12-08'), '2026-12-08');
  assert.equal(dateOnly('2026-12-08T00:00:00.000Z'), '2026-12-08');
  assert.equal(dateOnly(new Date(2026, 11, 8)), '2026-12-08');
  assert.equal(dateOnly(null), '');
});

test('buildNotificationEmail lists records and escapes HTML', () => {
  const { subject, text, html } = buildNotificationEmail({
    title: 'Contract Ended',
    intro: 'Two contracts ended today.',
    items: [
      { name: 'Dela Cruz, <script>alert(1)</script>', detail: 'Job Order · ended 2026-12-08' },
      'Santos, Ana',
    ],
  });

  assert.equal(subject, '[DOTr HRIS] Contract Ended');
  assert.match(text, /Two contracts ended today\./);
  assert.match(text, /- Dela Cruz, <script>alert\(1\)<\/script> — Job Order · ended 2026-12-08/);
  assert.match(text, /- Santos, Ana/);
  assert.ok(!html.includes('<script>'), 'HTML must escape record names');
  assert.match(html, /&lt;script&gt;/);
});

test('sendNotificationEmail never delivers from an automated test process', async (t) => {
  withRecipientEnv('hr@dotr.gov.ph', t);

  const result = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'x',
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: false, reason: 'test_process' });
});

test('sendNotificationEmail skips an empty digest (nothing to report)', async () => {
  const result = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'Nothing found.',
    items: [],
    mailer: { isConfigured: () => true, sendMail: async () => assert.fail('must not send') },
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: false, reason: 'no_items' });
});

test('sendNotificationEmail reports not_configured without touching SMTP', async () => {
  const result = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'x',
    items: [{ name: 'Reyes, Kim' }],
    mailer: { isConfigured: () => false, sendMail: async () => assert.fail('must not send') },
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: false, reason: 'not_configured' });
});

test('sendNotificationEmail sends once to the configured recipients', async (t) => {
  withRecipientEnv('hr@dotr.gov.ph; ops@dotr.gov.ph', t);
  const sent = [];
  const result = await sendNotificationEmail({
    title: 'Suspension Ended',
    intro: 'One suspension ended today.',
    items: [{ name: 'Reyes, Kim', detail: 'ended 2026-12-08' }],
    mailer: {
      isConfigured: () => true,
      sendMail: async (message) => {
        sent.push(message);
        return { sent: true };
      },
    },
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: true, recipients: 2 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'hr@dotr.gov.ph, ops@dotr.gov.ph');
  assert.equal(sent[0].subject, '[DOTr HRIS] Suspension Ended');
  assert.match(sent[0].text, /Reyes, Kim — ended 2026-12-08/);
});

test('sendNotificationEmail falls back to active accounts and skips when there are none', async (t) => {
  withRecipientEnv(undefined, t);

  const accounts = [];
  const db = {
    async query(sql) {
      assert.match(sql, /FROM users/);
      return [accounts, []];
    },
  };

  const skipped = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'x',
    items: [{ name: 'Reyes, Kim' }],
    db,
    mailer: { isConfigured: () => true, sendMail: async () => assert.fail('must not send') },
    logger: silentLogger,
  });
  assert.deepEqual(skipped, { sent: false, reason: 'no_recipients' });

  accounts.push({ email: 'admin@dotr.gov.ph' });
  const sent = [];
  const result = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'x',
    items: [{ name: 'Reyes, Kim' }],
    db,
    mailer: {
      isConfigured: () => true,
      sendMail: async (message) => {
        sent.push(message);
        return { sent: true };
      },
    },
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: true, recipients: 1 });
  assert.equal(sent[0].to, 'admin@dotr.gov.ph');
});

test('sendNotificationEmail never throws when the mail server fails', async (t) => {
  withRecipientEnv('hr@dotr.gov.ph', t);

  const result = await sendNotificationEmail({
    title: 'Contract Ended',
    intro: 'x',
    items: [{ name: 'Reyes, Kim' }],
    mailer: {
      isConfigured: () => true,
      sendMail: async () => {
        throw new Error('ECONNREFUSED');
      },
    },
    logger: silentLogger,
  });

  assert.deepEqual(result, { sent: false, reason: 'send_failed' });
});

test('a repeated birthday sweep does not re-email the same people', async (t) => {
  withRecipientEnv('hr@dotr.gov.ph', t);

  const people = [
    { personnel_id: 1, full_name: 'Alex Male', date_of_birth: '1990-11-05', sex: 'Male' },
  ];
  let inserts = 0;
  const db = {
    async query(sql) {
      if (sql.includes('FROM personnel p')) return [people, []];
      if (sql.includes('INSERT INTO notifications')) {
        inserts += 1;
        if (inserts > 1) {
          // Mirrors uq_notifications_dedup_key rejecting the second sweep.
          const err = new Error("Duplicate entry for key 'uq_notifications_dedup_key'");
          err.code = 'ER_DUP_ENTRY';
          throw err;
        }
        return [{ insertId: 1 }, []];
      }
      return [{}, []];
    },
  };
  const sent = [];
  const args = {
    db,
    logger: silentLogger,
    now: new Date('2026-11-05T04:00:00.000Z'),
    mailer: {
      isConfigured: () => true,
      sendMail: async (message) => {
        sent.push(message);
        return { sent: true };
      },
    },
  };

  const first = await processBirthdayReminders(args);
  const second = await processBirthdayReminders(args);

  assert.equal(first.emailed, 1);
  assert.equal(second.emailed, 0);
  assert.equal(sent.length, 1, 'the hourly sweep must not re-mail today\'s birthday');
});

test('the birthday sweep sends one digest for everyone celebrating today', async (t) => {
  withRecipientEnv('hr@dotr.gov.ph', t);

  const people = [
    { personnel_id: 1, full_name: 'Alex Male', date_of_birth: '1990-11-05', sex: 'Male' },
    { personnel_id: 2, full_name: 'Alex Female', date_of_birth: '1990-11-05', sex: 'Female' },
  ];
  const db = {
    async query(sql) {
      if (sql.includes('FROM personnel p')) return [people, []];
      if (sql.includes('INSERT INTO notifications')) return [{ insertId: 1 }, []];
      return [{}, []];
    },
  };
  const sent = [];
  const logger = { error() {}, warn() {}, info() {}, debug() {} };

  const summary = await processBirthdayReminders({
    db,
    logger,
    now: new Date('2026-11-05T04:00:00.000Z'),
    mailer: {
      isConfigured: () => true,
      sendMail: async (message) => {
        sent.push(message);
        return { sent: true };
      },
    },
  });

  assert.equal(summary.notified, 2);
  assert.equal(summary.emailed, 1);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Alex Male/);
  assert.match(sent[0].text, /Alex Female/);
});
