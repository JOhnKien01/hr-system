#!/usr/bin/env node
// scripts/seedContractBatch.js
//
// Adds N synthetic Contract of Service / Job Order employees through
// POST /employees/bulk, so the COS/JO list has enough rows to exercise
// pagination and long-table rendering.
//
// Usage (from backend/):
//   node scripts/seedContractBatch.js --count 50
//   node scripts/seedContractBatch.js --count 50 --cleanup
//
// The target database is whichever DB_NAME the loaded env file selects; it is
// printed before any write. A temporary admin account is created only to open
// a session and is deleted at the end.

const path = require('path');

require('dotenv').config({
  path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'),
});

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

const args = process.argv.slice(2);
const argValue = (flag) => {
  const i = args.indexOf(flag);
  return i === -1 ? null : args[i + 1];
};

const API = (argValue('--api') || `http://localhost:${process.env.PORT || 5000}/api`).replace(/\/$/, '');
const COUNT = Math.min(Math.max(Number(argValue('--count')) || 50, 1), 200);

// Names and titles used only to make the table rows look different.
const FIRST_NAMES = [
  'Jose', 'Antonio', 'Ramon', 'Eduardo', 'Fernando', 'Alfredo', 'Francisco',
  'Emilio', 'Ernesto', 'Benjamin', 'Danilo', 'Arturo', 'Salvador', 'Wilfredo',
  'Rosa', 'Teresa', 'Elena', 'Dolores', 'Isabel', 'Victoria', 'Consuelo',
  'Flora', 'Herminia', 'Leticia', 'Norma', 'Perla', 'Susana', 'Marites',
  'Maria', 'Adela', 'Concepcion', 'Estela', 'Corazon', 'Cristina', 'Marilou',
];
const LAST_NAMES = [
  'Garcia', 'Andres', 'Aquino', 'Diaz', 'Gonzales', 'Javier', 'Manalo',
  'Pascual', 'Salazar', 'Valdez', 'Zamora', 'Cabrera', 'Fabian', 'Ibarra',
  'Pineda', 'Santos', 'Mendoza', 'Marquez', 'Bautista', 'Esguerra',
  'Hernandez', 'Navarro', 'Quijano', 'Tolentino', 'Villanueva', 'Abad',
  'Domingo', 'Gutierrez', 'Jimenez', 'Nolasco', 'Quinto', 'Reyes', 'Torres',
  'Castro', 'Flores', 'Ignacio', 'Lazaro', 'Ocampo', 'Ramos', 'Bernardo',
  'Enriquez', 'Herrera', 'Lim', 'Ortega', 'Dela Cruz', 'Magsaysay',
  'Pangilinan', 'Recto', 'Zamora', 'Villamor',
];
const POSITIONS = [
  'Administrative Support Staff',
  'Records and Document Management Assistant',
  'Contract Monitoring Assistant',
  'Human Resource Management Assistant',
  'Data Encoder and Records Clerk',
  'Office Support Staff for Procurement Services',
  'Technical Assistant for Information Systems',
  'Administrative Aide for Finance and Accounting',
  'Customer Service and Front Desk Assistant',
  'Project Monitoring Assistant',
  'Document Controller for Infrastructure Projects',
  'Transport Operations Support Staff',
];
const CONTRACT_TYPES = ['Contract of Service', 'Job Order'];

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
    if (cookie.startsWith('connect.sid=')) sessionCookie = cookie.split(';')[0];
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      `${method} ${pathname} failed (${response.status}): ${
        payload.error || payload.message || response.statusText
      }`,
    );
    error.body = payload;
    throw error;
  }
  return payload;
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function randomDate(yearFrom, yearTo) {
  const year = yearFrom + Math.floor(Math.random() * (yearTo - yearFrom + 1));
  const month = 1 + Math.floor(Math.random() * 12);
  const day = 1 + Math.floor(Math.random() * 28);
  return iso(new Date(Date.UTC(year, month - 1, day)));
}

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
}

function addMonths(isoDate, months) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return iso(date);
}

async function createTempAdmin() {
  const suffix = `${Date.now()}${crypto.randomBytes(3).toString('hex')}`;
  const email = `visual-batch-${suffix}@hrsystem.local`;
  const password = `Aa1!${crypto.randomBytes(16).toString('hex')}`;
  const hash = await bcrypt.hash(password, 10);

  const [result] = await pool.query(
    `INSERT INTO users (email, name, first_name, last_name, password_hash, role, status, email_verified)
     VALUES (?, 'Visual Batch Seeder', 'Visual', 'Batch Seeder', ?, 'admin', 'active', 1)`,
    [email, hash],
  );

  return { id: result.insertId, email, password };
}

async function deleteTempAdmin(user) {
  if (!user) return;
  await pool.query('DELETE FROM users WHERE id = ?', [user.id]);
}

function buildEmployees(count) {
  const tag = String(Date.now()).slice(-6);
  const serialBase = Date.now() % 1000000;

  return Array.from({ length: count }, (_, index) => {
    const first = FIRST_NAMES[(index * 7 + 3) % FIRST_NAMES.length];
    const last = LAST_NAMES[(index * 11 + 5) % LAST_NAMES.length];
    const type = CONTRACT_TYPES[index % CONTRACT_TYPES.length];
    const start = randomDate(2023, 2026);
    const end = addDays(addMonths(start, 6), -1);
    const serial = String(index + 1).padStart(3, '0');
    const sex = index % 2 === 0 ? 'Female' : 'Male';

    return {
      firstName: first,
      middleName: LAST_NAMES[(index * 13 + 2) % LAST_NAMES.length],
      lastName: last,
      sex,
      civilStatus: index % 3 === 0 ? 'Single' : 'Married',
      citizenship: 'Filipino',
      dateOfBirth: randomDate(1975, 2002),
      birthplace: 'Metro Manila',
      tinNumber: `${String(serialBase + index).padStart(9, '0')}${String(index).padStart(3, '0')}`,
      emailAddress: `${first}.${last}.${serial}.${tag}@example.com`
        .toLowerCase()
        .replace(/\s+/g, ''),
      mobileNumber: `+639${String(serialBase + index).padStart(9, '0').slice(-9)}`,
      residentialAddress: 'Quezon City, Metro Manila',
      employmentType: 'Contract',
      position: POSITIONS[index % POSITIONS.length],
      statusName: type,
      engagementDate: start,
      separationDate: end,
    };
  });
}

(async () => {
  const tempAdmin = await (async () => {
    const [[dbInfo]] = await pool.query('SELECT DATABASE() AS db, @@port AS port');
    console.log(`Target API: ${API}`);
    console.log(`Target DB : ${dbInfo.db} @ localhost:${dbInfo.port}`);
    return createTempAdmin();
  })();

  try {
    await api('POST', '/auth/login', {
      email: tempAdmin.email,
      password: tempAdmin.password,
      rememberMe: false,
    });

    const employees = buildEmployees(COUNT);
    const result = await api('POST', '/employees/bulk', { employees });
    const failed = Object.keys(result.errors || {}).length;

    console.log(`Created ${result.created?.length || 0} of ${COUNT} contract employee(s).`);
    if (failed) {
      for (const [row, message] of Object.entries(result.errors)) {
        console.log(`  Row ${Number(row) + 1}: ${message}`);
      }
    }
  } finally {
    try {
      await api('POST', '/auth/logout').catch(() => {});
    } catch {}
    await deleteTempAdmin(tempAdmin);
    console.log('Temporary seeding account removed.');
    process.exit(0);
  }
})().catch(async (err) => {
  console.error(`\nFailed: ${err.message}`);
  if (err.body?.fields) console.error(JSON.stringify(err.body.fields, null, 2));
  process.exit(1);
});
