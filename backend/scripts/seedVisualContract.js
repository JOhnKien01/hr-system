#!/usr/bin/env node
// scripts/seedVisualContract.js
//
// Creates ONE synthetic Contract of Service / Job Order employee with a long
// history, for visual (layout) testing:
//   • 17 contract periods (1 original + 16 renewals, alternating COS / JO)
//   • 18 certificate history rows (COE / COS) with real stored PDFs
//   • long name, position, address and file names to stress table layouts
//
// Everything is written through the real API, so validation, audit rows and
// storage behave exactly like a user action. A temporary admin account is
// created only to obtain a session and is deleted again at the end.
//
// Usage (from backend/):
//   node scripts/seedVisualContract.js
//   node scripts/seedVisualContract.js --api http://localhost:5000/api
//   node scripts/seedVisualContract.js --cleanup <personnelId>
//
// The target database is whichever DB_NAME the loaded env file selects.
// Confirmed in the output before any write.

const path = require('path');

require('dotenv').config({
  path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'),
});

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { resolveStoredFile, removeStoredFile } = require('../utils/recordFileStore');

const args = process.argv.slice(2);
const argValue = (flag) => {
  const i = args.indexOf(flag);
  return i === -1 ? null : args[i + 1];
};

const API = (
  argValue('--api') || `http://localhost:${process.env.PORT || 5000}/api`
).replace(/\/$/, '');

const CLEANUP_ID = argValue('--cleanup');

// ── Minimal, valid PDF (for certificate preview/download) ────────────────────

function escapePdfText(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function makePdf(title, lines) {
  const content = [
    'BT',
    '/F1 16 Tf',
    '72 740 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 10 Tf',
    ...lines.flatMap((line) => ['0 -20 Td', `(${escapePdfText(line)}) Tj`]),
    'ET',
  ].join('\n');

  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objects[3] =
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
    '/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[5] = `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`;

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (let i = 1; i < objects.length; i += 1) {
    offsets[i] = Buffer.byteLength(pdf);
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

// ── HTTP helpers ─────────────────────────────────────────────────────────────

let sessionCookie = '';

async function api(method, pathname, body) {
  const response = await fetch(`${API}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);
  for (const cookie of setCookies) {
    if (cookie.startsWith('connect.sid=')) {
      sessionCookie = cookie.split(';')[0];
    }
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      `${method} ${pathname} failed (${response.status}): ${
        payload.error || payload.message || response.statusText
      }`,
    );
    error.body = payload;
    error.status = response.status;
    throw error;
  }
  return payload;
}

// ── Temporary seeding account ────────────────────────────────────────────────

async function createTempAdmin() {
  const suffix = `${Date.now()}${crypto.randomBytes(3).toString('hex')}`;
  const email = `visual-seed-${suffix}@hrsystem.local`;
  const name = 'Visual Test Seeder';
  const password = `Aa1!${crypto.randomBytes(16).toString('hex')}`;
  const hash = await bcrypt.hash(password, 10);

  const [result] = await pool.query(
    `INSERT INTO users (email, name, first_name, last_name, password_hash, role, status, email_verified)
     VALUES (?, ?, ?, ?, ?, 'admin', 'active', 1)`,
    [email, name, 'Visual', 'Test Seeder', hash],
  );

  return { id: result.insertId, email, password };
}

async function deleteTempAdmin(user) {
  if (!user) return;
  try {
    await pool.query('DELETE FROM hris_sessions WHERE JSON_EXTRACT(data, "$.passport.user") = ?', [user.id]);
  } catch {
    // Session table shape differs between installs; the user delete below is
    // still safe because hris_sessions has no FK to users.
  }
  await pool.query('DELETE FROM user_permissions WHERE user_id = ?', [user.id]);
  await pool.query('DELETE FROM users WHERE id = ?', [user.id]);
}

// ── Date helpers ─────────────────────────────────────────────────────────────

const iso = (date) => date.toISOString().slice(0, 10);

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
}

function endOfMonth(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return iso(date);
}

function addMonths(isoDate, months) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return iso(date);
}

// A "YYYY-MM-15" date that many months before today (never rolls over a month).
function monthsAgoIso(monthsAgo) {
  const now = new Date();
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() - monthsAgo;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}-15`;
}

// ── Demo employee payload ────────────────────────────────────────────────────

const FIRST_PERIOD_START = '2019-01-07';
const FIRST_PERIOD_END = '2019-06-30';
const RENEWAL_COUNT = 16;
const CERTIFICATE_COUNT = 18;

function buildEmployeePayload(tag) {
  return {
    firstName: 'Maria Clara',
    middleName: 'Delos Reyes',
    lastName: 'Villanueva-Santiago',
    suffixName: 'III',
    sex: 'Female',
    civilStatus: 'Married',
    citizenship: 'Filipino',
    dateOfBirth: '1988-04-17',
    birthplace: 'Quezon City',
    tinNumber: `${String(Date.now()).slice(-9)}${crypto.randomInt(100, 999)}`,
    emailAddress: `maria.clara.visual.${tag}@example.com`,
    mobileNumber: '+639171234567',
    residentialAddress:
      'Unit 1207, Tower B, The Grand Residences at Eastwood City, 12 Orchard Road, ' +
      'Barangay Bagumbayan, Quezon City, Metro Manila 1110, Philippines',
    eligibility: 'Career Service Professional',
    employmentType: 'Contract',
    position:
      'Administrative Support Staff for Records, Document Management and ' +
      'Contract Monitoring Services under the Human Resource Management Division',
    statusName: 'Contract of Service',
    engagementDate: FIRST_PERIOD_START,
    separationDate: FIRST_PERIOD_END,
  };
}

// ── Seed ─────────────────────────────────────────────────────────────────────

async function seed() {
  const [[dbInfo]] = await pool.query(
    'SELECT DATABASE() AS db, @@hostname AS host, @@port AS port',
  );
  console.log(`Target API: ${API}`);
  console.log(`Target DB : ${dbInfo.db} @ ${dbInfo.host}:${dbInfo.port}`);

  const tempAdmin = await createTempAdmin();
  console.log(`Temporary seeding account #${tempAdmin.id} created (removed at the end).`);

  try {
    await api('POST', '/auth/login', {
      email: tempAdmin.email,
      password: tempAdmin.password,
      rememberMe: false,
    });
    console.log('Session established.');

    const tag = String(Date.now()).slice(-6);
    const created = await api('POST', '/employees', buildEmployeePayload(tag));
    const personnelId = created.personnelId;
    console.log(`Employee created: personnel_id=${personnelId}`);

    // Renew the contract repeatedly, alternating COS and JO.
    let start = FIRST_PERIOD_START;
    let end = FIRST_PERIOD_END;
    let type = 'Contract of Service';

    for (let i = 0; i < RENEWAL_COUNT; i += 1) {
      start = addDays(end, 1);
      end = endOfMonth(addMonths(start, 5));
      type = type === 'Contract of Service' ? 'Job Order' : 'Contract of Service';

      await api('POST', `/employees/contract/${personnelId}/decision`, {
        action: 'renew',
        engagement_date: start,
        separation_date: end,
        employment_status_name: type,
      });
    }
    console.log(`Contract renewed ${RENEWAL_COUNT} time(s); last period ${start} – ${end}.`);

    // Certificate history: real PDFs stored through the API.
    const certificateTypes = ['Certificate of Employment', 'Certificate of Service'];
    const purposes = [
      'Local travel abroad application',
      'Bank loan application',
      'Application for permanent employment',
      'Government housing loan requirement',
      'School enrolment of dependent',
      'Visa application supporting document',
      'Retirement benefit inquiry',
      'Medical assistance application',
    ];

    const certificateIds = [];
    for (let i = 0; i < CERTIFICATE_COUNT; i += 1) {
      const certificateType = certificateTypes[i % certificateTypes.length];
      const issuedDate = monthsAgoIso((CERTIFICATE_COUNT - i) * 2);
      const label = certificateType === 'Certificate of Employment' ? 'COE' : 'COS';
      const fileName =
        `${label}_Villanueva-Santiago_Maria_Clara_Delos_Reyes_III_` +
        `${issuedDate.replace(/-/g, '')}_HRMD_Records_Document_Management_Unit.pdf`;
      const pdf = makePdf(certificateType, [
        'Department of Transportation — Human Resource Management Division',
        'Employee: Maria Clara Delos Reyes Villanueva-Santiago III',
        `Certificate date: ${issuedDate}`,
        `Contract: ${type}`,
        `Purpose: ${purposes[i % purposes.length]}`,
        'This is a synthetic certificate generated for visual testing.',
      ]);

      const result = await api('POST', `/employees/${personnelId}/certificates`, {
        certificateType,
        requestKey: `visual-seed-${tag}-cert-${i}`,
        fileName,
        fileBase64: pdf.toString('base64'),
        metadata: {
          issuedDate,
          employmentStatus: type,
          employmentPeriod: `${start} to ${end}`,
          position:
            'Administrative Support Staff for Records, Document Management and Contract Monitoring',
          contractType: type,
          requester: 'Maria Clara Delos Reyes Villanueva-Santiago III',
          signatoryName: 'Atty. Maria Cristina P. Fernandez-Bautista',
          signatoryPosition:
            'Chief, Human Resource Management Division, Department of Transportation',
          purpose: purposes[i % purposes.length],
        },
      });

      certificateIds.push({
        id: result.certificate.certificate_id,
        daysAgo: (CERTIFICATE_COUNT - i) * 45,
      });
    }

    // Spread the generated dates so the list shows a realistic timeline.
    for (const item of certificateIds) {
      await pool.query(
        'UPDATE certificate_history SET generated_at = DATE_SUB(NOW(), INTERVAL ? DAY) WHERE certificate_id = ?',
        [item.daysAgo, item.id],
      );
    }
    console.log(`Certificate history rows created: ${certificateIds.length}.`);

    console.log('\nDone.');
    console.log(`Open the app → Contract of Service → search "Villanueva-Santiago".`);
    console.log(`Employee id: ${personnelId}`);
    console.log(`Clean up with: node scripts/seedVisualContract.js --cleanup ${personnelId}`);
  } finally {
    try {
      await api('POST', '/auth/logout').catch(() => {});
    } catch {}
    await deleteTempAdmin(tempAdmin);
    console.log('Temporary seeding account removed.');
  }
}

// ── Cleanup ──────────────────────────────────────────────────────────────────

async function cleanup(personnelId) {
  const [[dbInfo]] = await pool.query('SELECT DATABASE() AS db');
  console.log(`Target DB: ${dbInfo.db}`);
  console.log(`Removing synthetic demo employee #${personnelId}…`);

  const [certs] = await pool.query(
    'SELECT stored_name FROM certificate_history WHERE personnel_id = ?',
    [personnelId],
  );
  for (const cert of certs) {
    const file = resolveStoredFile('certificates', cert.stored_name);
    if (file) await removeStoredFile(file);
  }

  const [bridges] = await pool.query(
    'SELECT contract_employment_id, contract_information_id FROM contract_employment WHERE personnel_id = ?',
    [personnelId],
  );

  await pool.query('DELETE FROM certificate_history WHERE personnel_id = ?', [personnelId]);
  await pool.query('DELETE FROM audit_log WHERE personnel_id = ?', [personnelId]);

  for (const bridge of bridges) {
    await pool.query(
      'DELETE FROM contract_service_record WHERE contract_employment_id = ?',
      [bridge.contract_employment_id],
    );
  }
  await pool.query('DELETE FROM contract_employment WHERE personnel_id = ?', [personnelId]);
  for (const bridge of bridges) {
    await pool.query('DELETE FROM contract_information WHERE contract_information_id = ?', [
      bridge.contract_information_id,
    ]);
  }

  await pool.query('DELETE FROM contact_information WHERE personnel_id = ?', [personnelId]);
  await pool.query('DELETE FROM personnel_eligibility WHERE personnel_id = ?', [personnelId]);
  await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);

  console.log('Removed.');
}

// ── Run ──────────────────────────────────────────────────────────────────────

(async () => {
  try {
    if (CLEANUP_ID) {
      const id = Number(CLEANUP_ID);
      if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid personnel id.');
      await cleanup(id);
    } else {
      await seed();
    }
    process.exit(0);
  } catch (err) {
    console.error(`\nFailed: ${err.message}`);
    if (err.cause) console.error('Cause:', err.cause.code || err.cause.message || err.cause);
    if (err.body?.fields) console.error(JSON.stringify(err.body.fields, null, 2));
    process.exit(1);
  }
})();
