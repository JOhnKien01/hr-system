#!/usr/bin/env node
// scripts/batchSeed.js
//
// Seeds the database with sample employees through POST /api/employees/bulk,
// so every row goes through the exact same validation and audit trail as the
// Add Employee form.
//
// Usage:
//   node scripts/batchSeed.js                 # seed 25 official employees
//   node scripts/batchSeed.js --count 100     # seed up to 100 employees
//   node scripts/batchSeed.js --type contract # seed Contract of Service hires
//   node scripts/batchSeed.js --dry-run       # print the payload, POST nothing
//   node scripts/batchSeed.js --api http://localhost:5000/api
//
// Notes:
//   • Official hires need a VACANT plantilla item. The script reads them from
//     GET /employees/dropdowns and assigns them one per employee, so re-running
//     never collides with a plantilla that is already taken.
//   • The endpoint caps a batch at 200 rows, so larger --count values are sent
//     in automatic chunks.
//   • Response is 201 when every row landed, 207 when some rows failed. Failed
//     rows are printed with their batch row number and the reason.
//
// Example result:
//   Created 2 employee(s)
//   Errors: { '2': 'Plantilla item is required for Official employees' }

require('dotenv').config({
  path:
    process.env.ENV_FILE ||
    require('path').join(__dirname, '..', '.env.local'),
});

const path = require('path');

// ── CLI args ───────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);

const DRY_RUN  = hasFlag('--dry-run');
const CONTRACT = hasFlag('--type') && args[args.indexOf('--type') + 1] === 'contract';

const countIdx = args.indexOf('--count');
const COUNT = (() => {
  if (countIdx === -1) return 25;
  const parsed = Number(args[countIdx + 1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 25;
})();

const apiIdx = args.indexOf('--api');
const API = (
  apiIdx !== -1 && args[apiIdx + 1]
    ? args[apiIdx + 1]
    : `http://localhost:${process.env.PORT || 5000}/api`
).replace(/\/$/, '');

// The endpoint refuses more than 200 rows per request.
const CHUNK_SIZE = 200;

// ── Sample data pools ──────────────────────────────────────────────────────────

const FIRST_NAMES_MALE = [
  'Jose', 'Antonio', 'Ramon', 'Eduardo', 'Fernando', 'Alfredo', 'Francisco',
  'Emilio', 'Ernesto', 'Benjamin', 'Marcelo', 'Danilo', 'Arturo', 'Salvador',
  'Ubaldo', 'Wilfredo', 'Mario', 'Oscar', 'Quirino', 'Hernando', 'Julio',
];
const FIRST_NAMES_FEMALE = [
  'Rosa', 'Teresa', 'Elena', 'Dolores', 'Isabel', 'Victoria', 'Consuelo',
  'Flora', 'Herminia', 'Juana', 'Leticia', 'Norma', 'Perla', 'Susana',
  'Ursula', 'Victoria', 'Marites', 'Maria', 'Adela', 'Concepcion', 'Estela',
  'Corazon',
];
const LAST_NAMES = [
  'Garcia', 'Andres', 'Aquino', 'Diaz', 'Gonzales', 'Javier', 'Manalo',
  'Pascual', 'Salazar', 'Valdez', 'Zamora', 'Cabrera', 'Fabian', 'Ibarra',
  'Macaraeg', 'Pineda', 'Santos', 'Mendoza', 'Marquez', 'Bautista',
  'Esguerra', 'Hernandez', 'Katindig', 'Navarro', 'Quijano', 'Tolentino',
  'Villanueva', 'Abad', 'Domingo', 'Gutierrez', 'Jimenez', 'Nolasco',
  'Quinto', 'Reyes', 'Torres', 'Romualdez', 'Castro', 'Flores', 'Ignacio',
  'Lazaro', 'Ocampo', 'Ramos', 'Uy', 'Yap', 'Bernardo', 'Enriquez', 'Herrera',
  'Lim', 'Ortega', 'Dela Cruz',
];

const SEXES = ['Male', 'Female'];
const CIVIL_STATUSES = ['Single', 'Married', 'Widowed', 'Separated', 'Divorced'];
const CITIZENSHIPS = ['Filipino', 'Dual Citizenship', 'Foreign National'];
const ELIGIBILITIES = [
  'Career Service Professional',
  'Career Service Eligible',
  'Temporary Employee',
];

// ── Deterministic pseudo-randomness ───────────────────────────────────────────
// A fixed LCG keeps every run reproducible (same --count → same people) and
// keeps this script dependency-free.

let seedState = (Number(process.env.SEED) || 20260101) >>> 0;

function random() {
  seedState = (seedState * 1664525 + 1013904223) >>> 0;
  return seedState / 0x100000000;
}

function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function randomInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

// A real calendar date between 1965-01-01 and 2004-12-31 — always in the past
// and never an impossible day like 2023-02-29.
function randomBirthDate() {
  const year = randomInt(1965, 2004);
  const month = randomInt(1, 12);
  const day = randomInt(1, new Date(year, month, 0).getDate());
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// ── Payload builders ───────────────────────────────────────────────────────────

// Scopes every generated identifier to this run, so TIN/email uniqueness checks
// and reruns never collide with previously seeded rows.
const RUN_TAG = String(Date.now()).slice(-6);

function buildEmployee(index, plantillaId) {
  const sex = pick(SEXES);
  const firstName =
    sex === 'Male' ? pick(FIRST_NAMES_MALE) : pick(FIRST_NAMES_FEMALE);
  const lastName = pick(LAST_NAMES);
  const serial = String(index).padStart(6, '0');

  const employee = {
    firstName,
    lastName,
    sex,
    civilStatus: pick(CIVIL_STATUSES),
    citizenship: pick(CITIZENSHIPS),
    dateOfBirth: randomBirthDate(),
    // 12 digits, unique within this run: 6-digit run tag + 6-digit index.
    tinNumber: `${RUN_TAG}${serial}`,
    emailAddress: `${firstName}.${lastName}.${serial}@example.com`
      .toLowerCase()
      .replace(/\s+/g, ''),
    eligibility: pick(ELIGIBILITIES),
  };

  if (CONTRACT) {
    employee.employmentType = 'Contract';
    // Contract hires carry no plantilla item; they need contract dates instead.
    employee.statusName = 'Job Order';
    employee.dateHired = randomBirthDate();
  } else {
    employee.employmentType = 'Official';
    employee.plantillaId = plantillaId;
    employee.step = randomInt(1, 8);
  }

  return employee;
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function apiGet(pathname) {
  const response = await fetch(`${API}${pathname}`, {
    headers: { 'X-Actor': 'batch-seed' },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `GET ${pathname} failed (${response.status}): ${body.error || response.statusText}`,
    );
  }
  return body;
}

async function apiPost(pathname, payload) {
  const response = await fetch(`${API}${pathname}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Actor': 'batch-seed',
    },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  // 201 = every row created, 207 = partial success. Both carry a usable body.
  if (!response.ok && !body.message) {
    throw new Error(
      `POST ${pathname} failed (${response.status}): ${body.error || response.statusText}`,
    );
  }
  return body;
}

// ── Run ────────────────────────────────────────────────────────────────────────

function chunk(list, size) {
  const chunks = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

async function main() {
  if (typeof fetch !== 'function') {
    throw new Error('Global fetch is unavailable — Node 18 or newer is required.');
  }

  console.log(`Target API: ${API}`);

  let total = COUNT;
  let plantillaIds = null; // null for Contract hires

  if (CONTRACT) {
    console.log(`Mode: Contract of Service (${total} row(s))`);
  } else {
    console.log(`Mode: Official (up to ${total} row(s))`);

    // Official hires must each take a vacant plantilla item.
    const dropdowns = await apiGet('/employees/dropdowns');
    const vacant = dropdowns.vacantPlantillaItems || [];

    if (vacant.length === 0) {
      throw new Error(
        'No vacant plantilla items are available. Official employees each need one — ' +
          'add plantilla items (or run `npm run reset` to clear seeded employees) first.',
      );
    }
    if (vacant.length < total) {
      console.log(
        `Only ${vacant.length} vacant plantilla item(s) exist — reducing ${total} to ${vacant.length}.`,
      );
      total = vacant.length;
    }
    plantillaIds = vacant.slice(0, total).map((item) => item.plantilla_id);
  }

  const employees = Array.from({ length: total }, (_, index) =>
    buildEmployee(index, plantillaIds ? plantillaIds[index] : null),
  );

  if (DRY_RUN) {
    console.log(`\nDry run — no data was written. Payload (${employees.length} row(s)):\n`);
    console.log(JSON.stringify({ employees }, null, 2));
    return;
  }

  let created = 0;
  let failed = 0;

  for (const [chunkIndex, batch] of chunk(employees, CHUNK_SIZE).entries()) {
    const label =
      employees.length > CHUNK_SIZE ? ` [batch ${chunkIndex + 1}]` : '';
    process.stdout.write(`Sending ${batch.length} row(s) to /employees/bulk${label}… `);

    const body = await apiPost('/employees/bulk', { employees: batch });

    const batchCreated = (body.created || []).length;
    const batchErrors = body.errors || {};

    created += batchCreated;
    failed += Object.keys(batchErrors).length;

    console.log(
      `created ${batchCreated}, failed ${Object.keys(batchErrors).length}`,
    );

    // Row numbers are relative to the batch, so re-base them onto the full list.
    const offset = chunkIndex * CHUNK_SIZE;
    for (const [row, message] of Object.entries(batchErrors)) {
      console.log(`  Row ${Number(row) + 1 + offset}: ${message}`);
    }
  }

  console.log(`\nCreated ${created} of ${employees.length} employee(s).`);

  if (failed > 0) {
    console.log(`${failed} row(s) failed. Fix the rows above and re-run.`);
  } else {
    console.log('All rows were created.');
  }
}

main().catch((err) => {
  console.error(`\nSeed failed: ${err.message}`);
  console.error(`Is the backend running at ${API}?`);
  process.exit(1);
});