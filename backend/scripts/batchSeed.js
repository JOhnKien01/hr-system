#!/usr/bin/env node
// scripts/batchSeed.js
//
// Seeds the database with sample employees through POST /api/employees/bulk,
// so every row goes through the exact same validation and audit trail as the
// Add Employee form.
//
// Usage:
//   node scripts/batchSeed.js                 # seed 100 official employees
//   node scripts/batchSeed.js --count 100     # seed up to 100 employees
//   node scripts/batchSeed.js --type contract # seed Contract of Service hires
//   node scripts/batchSeed.js --dry-run       # print the payload, POST nothing
//   node scripts/batchSeed.js --api http://localhost:5000/api
//
// Notes:
//   • Official hires need a VACANT plantilla item. The script reads them from
//     GET /employees/dropdowns and assigns them one per employee, so re-running
//     never collides with a plantilla that is already taken.
//   • Contract hires carry contract dates and employment status (Job Order / Contract of Service).
//   • The endpoint caps a batch at 200 rows per request (CHUNK_SIZE = 200).
//     The backend further processes them in smaller transactions (20 per chunk).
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
  if (countIdx === -1) return 100;
  const parsed = Number(args[countIdx + 1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 100;
})();

const apiIdx = args.indexOf('--api');
const API = (
  apiIdx !== -1 && args[apiIdx + 1]
    ? args[apiIdx + 1]
    : `http://localhost:${process.env.PORT || 5000}/api`
).replace(/\/$/, '');

// Max rows per HTTP request (validated by middleware).
const REQUEST_CHUNK_SIZE = 200;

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
const CONTRACT_STATUSES = ['Job Order', 'Contract of Service'];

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

// A date within the last 5 years (for contract engagement/separation dates).
function randomContractDate() {
  const year = randomInt(new Date().getFullYear() - 5, new Date().getFullYear());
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
    employee.statusName = pick(CONTRACT_STATUSES);
    employee.dateHired = randomContractDate();
    // ~20% chance of having a separation date (ended contract)
    if (random() < 0.2) {
      const hired = new Date(employee.dateHired);
      const sepYear = randomInt(hired.getFullYear(), new Date().getFullYear());
      const sepMonth = randomInt(hired.getMonth() + 1, 12);
      const sepDay = randomInt(1, new Date(sepYear, sepMonth, 0).getDate());
      employee.dateSeparated = `${sepYear}-${String(sepMonth).padStart(2, '0')}-${String(sepDay).padStart(2, '0')}`;
      employee.separationCause = pick([
        'End of Contract',
        'Resignation',
        'Non-renewal',
        'Transfer to Other Agency',
      ]);
    }
  } else {
    employee.employmentType = 'Official';
    employee.plantillaId = plantillaId;
    employee.step = randomInt(1, 8);
  }

  return employee;
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function apiGet(pathname) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API}${pathname}`, {
      headers: { 'X-Actor': 'batch-seed' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        `GET ${pathname} failed (${response.status}): ${body.error || response.statusText}`,
      );
    }
    return body;
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') throw new Error(`GET ${pathname} timed out after 15s`);
    throw err;
  }
}

async function apiPost(pathname, payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(`${API}${pathname}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Actor': 'batch-seed',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const body = await response.json().catch(() => ({}));
    if (!response.ok && !body.message) {
      throw new Error(
        `POST ${pathname} failed (${response.status}): ${body.error || response.statusText}`,
      );
    }
    return body;
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') throw new Error(`POST ${pathname} timed out after 60s`);
    throw err;
  }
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

  for (const [reqChunkIndex, batch] of chunk(employees, REQUEST_CHUNK_SIZE).entries()) {
    const label = employees.length > REQUEST_CHUNK_SIZE ? ` [request ${reqChunkIndex + 1}]` : '';
    process.stdout.write(`Sending ${batch.length} row(s) to /employees/bulk${label}… `);

    try {
      const body = await apiPost('/employees/bulk', { employees: batch });

      const batchCreated = (body.created || []).length;
      const batchErrors = body.errors || {};

      created += batchCreated;
      failed += Object.keys(batchErrors).length;

      console.log(`created ${batchCreated}, failed ${Object.keys(batchErrors).length}`);

      const offset = reqChunkIndex * REQUEST_CHUNK_SIZE;
      for (const [row, message] of Object.entries(batchErrors)) {
        console.log(`  Row ${Number(row) + 1 + offset}: ${message}`);
      }
    } catch (err) {
      console.log(`REQUEST FAILED: ${err.message}`);
      failed += batch.length;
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