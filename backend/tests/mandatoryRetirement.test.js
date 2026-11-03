// Official personnel — automatic mandatory retirement tests.
//
// Mandatory retirement is confirmed only by personnel.mandatory_retirement_effective_date.
// Date-of-birth monitoring and Optional Retirement are display-only and never trigger this job.
//
// Run with:  node --test tests/mandatoryRetirement.test.js
const assert = require('node:assert/strict');
const test = require('node:test');

const {
  RETIREMENT_ACTION,
  RETIREMENT_CAUSE,
  isDueForMandatoryRetirement,
  lastDayOfService,
  processMandatoryRetirements,
} = require('../utils/mandatoryRetirementJob');

const TODAY = '2026-08-27';
const NOW = new Date('2026-08-27T01:00:00.000Z'); // 09:00 Manila
const PROCESSED_AT = '2026-08-27 09:00';
const ARCHIVED_AT = '2026-08-27 09:00:00';

function official(overrides = {}) {
  const employeeId = overrides.employee_id ?? 1;
  return {
    employee_id: employeeId,
    full_name: overrides.full_name || `Official Employee ${employeeId}`,
    employment_type: 'Official',
    mandatory_retirement_effective_date: '2026-08-27',
    archived_at: null,
    official_employment_id: 1000 + employeeId,
    plantilla_id: 5000 + employeeId,
    item_number: `ITEM-${employeeId}`,
    plantilla_year: 2026,
    position_code: `POS-${employeeId}`,
    position_title: 'Plantilla Holder',
    ...overrides,
  };
}

function activeServiceRecord(employee, overrides = {}) {
  return {
    service_record_id: overrides.service_record_id ?? 10000 + employee.employee_id,
    official_employment_id: employee.official_employment_id,
    date_from: '2020-01-01',
    date_to: null,
    separation_cause: null,
    separation_date: null,
    ...overrides,
  };
}

function closedServiceRecord(employee, overrides = {}) {
  return activeServiceRecord(employee, {
    service_record_id: overrides.service_record_id ?? 20000 + employee.employee_id,
    date_to: '2019-12-31',
    separation_cause: 'Promotion',
    separation_date: '2020-01-01',
    ...overrides,
  });
}

// In-memory stand-in for MySQL. Models the official employee, official_employment,
// service records, audit/system logs, and gives rollback semantic: everything
// touched in a failed per-employee transaction is restored.
function fakeDb(initialEmployees, initialServiceRecords = [], { failIds = [] } = {}) {
  const rows = new Map(initialEmployees.map((employee) => [employee.employee_id, { ...employee }]));
  const appointments = initialEmployees
    .filter((employee) => employee.official_employment_id)
    .map((employee) => ({
      official_employment_id: employee.official_employment_id,
      personnel_id: employee.employee_id,
      plantilla_id: employee.plantilla_id,
      appointment_id: employee.appointment_id ?? null,
      step: employee.step ?? 1,
    }));
  const serviceRecords = new Map(
    initialServiceRecords.map((record) => [record.service_record_id, { ...record }]),
  );
  const state = { audit: [], system: [] };

  const clone = () => ({
    rows: new Map([...rows].map(([id, row]) => [id, { ...row }])),
    serviceRecords: new Map(
      [...serviceRecords].map(([id, record]) => [id, { ...record }]),
    ),
    appointments: appointments.map((appointment) => ({ ...appointment })),
    audit: state.audit.map((entry) => ({ ...entry })),
    system: state.system.map((entry) => ({ ...entry })),
  });

  const restore = (snapshot) => {
    rows.clear();
    serviceRecords.clear();
    for (const [id, row] of snapshot.rows) rows.set(id, { ...row });
    for (const [id, record] of snapshot.serviceRecords) serviceRecords.set(id, { ...record });
    appointments.splice(0, appointments.length, ...snapshot.appointments.map((item) => ({ ...item })));
    state.audit = snapshot.audit.map((entry) => ({ ...entry }));
    state.system = snapshot.system.map((entry) => ({ ...entry }));
  };

  let transactionSnapshot = null;

  const employmentForPersonnel = (personnelId) =>
    appointments.find((appointment) => appointment.personnel_id === personnelId);

  const connection = {
    rolledBack: false,
    async beginTransaction() {
      transactionSnapshot = clone();
      this.rolledBack = false;
    },
    async commit() {},
    async rollback() {
      this.rolledBack = true;
      restore(transactionSnapshot);
    },
    release() {},
    async query(sql, values = []) {
      const text = String(sql).replace(/\s+/g, ' ').trim();

      if (text.startsWith('SELECT p.personnel_id AS employee_id, p.employment_type')) {
        const row = rows.get(values[0]);
        const active = row &&
          row.employment_type === 'Official' &&
          !row.archived_at &&
          !row.trashed_at &&
          !row.deleted_at;
        return [
          active
            ? [{ ...row, retirement_effective_date: row.mandatory_retirement_effective_date }]
            : [],
          [],
        ];
      }

      if (text.startsWith('SELECT sr.service_record_id, sr.date_from')) {
        const appointment = employmentForPersonnel(values[0]);
        if (!appointment) return [[], []];
        const matching = [...serviceRecords.values()]
          .filter(
            (record) =>
              record.official_employment_id === appointment.official_employment_id &&
              record.date_to == null,
          )
          .sort((a, b) =>
            String(b.date_from || '').localeCompare(String(a.date_from || '')) ||
            b.service_record_id - a.service_record_id,
          );
        return [matching.slice(0, 1).map((record) => ({ ...record })), []];
      }

      if (text.startsWith('UPDATE service_record')) {
        const record = serviceRecords.get(values[3]);
        if (!record || record.date_to != null) return [{ affectedRows: 0 }, []];
        record.date_to = values[0];
        record.separation_date = values[1];
        record.separation_cause = values[2];
        return [{ affectedRows: 1 }, []];
      }

      if (text.startsWith('UPDATE personnel')) {
        const row = rows.get(values[0]);

        if (text.includes('SET mandatory_retirement_effective_date = NULL')) {
          if (!row || row.mandatory_retirement_effective_date !== values[1]) {
            return [{ affectedRows: 0 }, []];
          }
          row.mandatory_retirement_effective_date = null;
          return [{ affectedRows: 1 }, []];
        }

        if (failIds.includes(values[0])) throw new Error('simulated database failure');
        if (!row || row.archived_at || row.trashed_at || row.deleted_at) {
          return [{ affectedRows: 0 }, []];
        }
        row.archived_at = ARCHIVED_AT;
        row.trashed_at = null;
        row.deleted_at = null;
        return [{ affectedRows: 1 }, []];
      }

      if (text.startsWith('INSERT INTO audit_log')) {
        state.audit.push({
          personnel_id: values[0],
          category: values[1],
          old_value: values[2],
          new_value: values[3],
          action: values[4],
          performed_by: values[5],
        });
        return [{ affectedRows: 1, insertId: state.audit.length }, []];
      }

      if (text.startsWith('INSERT INTO system_log')) {
        state.system.push({
          performed_by: values[0],
          action: values[1],
          description: values[2],
        });
        return [{ affectedRows: 1 }, []];
      }

      return [{ affectedRows: 1 }, []];
    },
  };

  const db = {
    state,
    rows,
    appointments,
    serviceRecords,
    async query(sql) {
      const text = String(sql).replace(/\s+/g, ' ').trim();

      if (text.includes('mandatory_retirement_effective_date <= CURDATE()')) {
        const due = [...rows.values()].filter(
          (row) =>
            row.employment_type === 'Official' &&
            row.archived_at == null &&
            row.trashed_at == null &&
            row.deleted_at == null &&
            row.mandatory_retirement_effective_date != null &&
            String(row.mandatory_retirement_effective_date) <= TODAY,
        );
        return [
          due.map((row) => ({
            ...row,
            retirement_effective_date: row.mandatory_retirement_effective_date,
          })),
          [],
        ];
      }

      return [[], []];
    },
    async getConnection() {
      return connection;
    },
  };

  return db;
}

function fakeLogger() {
  const errors = [];
  const infos = [];
  return {
    errors,
    infos,
    debug() {},
    info(event, context) {
      infos.push({ event, context });
    },
    warn() {},
    error(event, context) {
      errors.push({ event, context });
    },
  };
}

test('mandatory dates are due on the Philippine date, never before', () => {
  assert.equal(lastDayOfService('2026-08-27'), '2026-08-26');
  assert.equal(lastDayOfService('2026-08-28'), '2026-08-27');
  assert.equal(isDueForMandatoryRetirement('2026-08-27', TODAY), true);
  assert.equal(isDueForMandatoryRetirement('2026-08-26', TODAY), true);
  assert.equal(isDueForMandatoryRetirement('2026-08-28', TODAY), false);

  for (const value of [null, undefined, '', 'not-a-date', '2026-02-30']) {
    assert.equal(isDueForMandatoryRetirement(value, TODAY), false);
    assert.equal(lastDayOfService(value), null);
  }
});

test('mandatory retirement effective today and in the past are retired and archived', async () => {
  const today = official({ employee_id: 1, mandatory_retirement_effective_date: '2026-08-27' });
  const past = official({
    employee_id: 2,
    full_name: 'Maria Santos',
    mandatory_retirement_effective_date: '2026-08-20',
  });
  const future = official({ employee_id: 3, mandatory_retirement_effective_date: '2026-08-28' });
  const db = fakeDb(
    [today, past, future],
    [activeServiceRecord(today), activeServiceRecord(past), closedServiceRecord(past), activeServiceRecord(future)],
  );

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.scanned, 2);
  assert.equal(summary.retired, 2);
  assert.deepEqual(
    summary.employees.map((employee) => employee.employee_id),
    [1, 2],
  );

  for (const id of [1, 2]) {
    assert.equal(db.rows.get(id).archived_at, ARCHIVED_AT);
    assert.equal(db.rows.get(id).mandatory_retirement_effective_date, null);
  }
  assert.equal(db.rows.get(3).archived_at, null);
  assert.equal(db.rows.get(3).mandatory_retirement_effective_date, '2026-08-28');

  assert.equal(db.serviceRecords.get(10001).date_to, '2026-08-26');
  assert.equal(db.serviceRecords.get(10001).separation_date, '2026-08-27');
  assert.equal(db.serviceRecords.get(10001).separation_cause, RETIREMENT_CAUSE);
  assert.equal(db.serviceRecords.get(10002).date_to, '2026-08-19');
  assert.equal(db.serviceRecords.get(10002).separation_date, '2026-08-20');
  assert.equal(db.serviceRecords.get(20002).date_to, '2019-12-31');
  assert.equal(db.serviceRecords.get(20002).separation_cause, 'Promotion');

  assert.equal(db.state.audit.length, 2);
  assert.equal(db.state.system.length, 2);
  const mariaAudit = db.state.audit.find((entry) => entry.personnel_id === 2);
  assert.equal(mariaAudit.performed_by, 'System (automatic)');
  assert.equal(mariaAudit.action, RETIREMENT_ACTION);
  assert.equal(mariaAudit.category, 'Employee Management');
  assert.ok(mariaAudit.new_value.includes('effective 2026-08-20'));
  assert.ok(mariaAudit.new_value.includes('last day 2026-08-19'));
  assert.ok(mariaAudit.new_value.includes(RETIREMENT_CAUSE));
});

test('optional retirement is never processed automatically', async () => {
  const optionalRetiree = official({
    employee_id: 10,
    full_name: 'Optional Retirement Candidate',
    mandatory_retirement_effective_date: null,
  });
  const db = fakeDb(
    [optionalRetiree],
    [activeServiceRecord(optionalRetiree)],
  );

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.scanned, 0);
  assert.equal(summary.retired, 0);
  assert.equal(db.rows.get(10).archived_at, null);
  assert.equal(db.serviceRecords.get(10010).date_to, null);
  assert.equal(db.state.audit.length, 0);
});

test('other separation reasons are not processed by the mandatory retirement job', async () => {
  const resignation = official({
    employee_id: 11,
    full_name: 'Not a Mandatory Retiree',
    mandatory_retirement_effective_date: null,
  });
  const contractEmployee = official({
    employee_id: 12,
    employment_type: 'Contract',
    mandatory_retirement_effective_date: '2026-08-20',
  });
  const db = fakeDb(
    [resignation, contractEmployee],
    [activeServiceRecord(resignation)],
  );

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.scanned, 0);
  assert.equal(db.rows.get(11).archived_at, null);
  assert.equal(db.rows.get(12).archived_at, null);
  assert.equal(db.serviceRecords.get(10011).date_to, null);
  assert.equal(db.state.audit.length, 0);
});

test('already archived personnel are skipped and not double-processed', async () => {
  const employee = official({
    employee_id: 13,
    mandatory_retirement_effective_date: '2026-08-20',
    archived_at: '2026-08-20 08:00:00',
  });
  const db = fakeDb([employee], [activeServiceRecord(employee)]);

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.scanned, 0);
  assert.equal(summary.retired, 0);
  assert.equal(db.state.audit.length, 0);
  assert.equal(db.state.system.length, 0);
  assert.equal(db.rows.get(13).mandatory_retirement_effective_date, '2026-08-20');
});

test('previously closed service records remain unchanged', async () => {
  const employee = official({
    employee_id: 14,
    mandatory_retirement_effective_date: '2026-08-27',
  });
  const oldPromotion = closedServiceRecord(employee, {
    service_record_id: 22001,
    date_to: '2021-06-30',
    separation_cause: 'Promotion',
    separation_date: '2021-07-01',
  });
  const openRecord = activeServiceRecord(employee, {
    service_record_id: 11001,
    date_from: '2021-07-01',
  });
  const db = fakeDb([employee], [oldPromotion, openRecord]);

  await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.deepEqual({ ...db.serviceRecords.get(22001) }, { ...oldPromotion });
  assert.equal(db.serviceRecords.get(11001).separation_cause, RETIREMENT_CAUSE);
});

test('missing or invalid mandatory retirement information is safely skipped', async () => {
  const missing = official({ employee_id: 15, mandatory_retirement_effective_date: null });
  const invalid = official({ employee_id: 16, mandatory_retirement_effective_date: '2026-02-30' });
  const missingServiceRecord = official({ employee_id: 17, mandatory_retirement_effective_date: '2026-08-20' });
  const db = fakeDb([missing, invalid, missingServiceRecord]);

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.scanned, 2);
  assert.equal(summary.retired, 0);
  assert.equal(summary.skipped, 2);
  assert.equal(db.rows.get(15).archived_at, null);
  assert.equal(db.rows.get(16).archived_at, null);
  assert.equal(db.rows.get(17).archived_at, null);
  assert.equal(db.state.audit.length, 0);
});

test('an open service record with separation data is not overwritten', async () => {
  const employee = official({
    employee_id: 19,
    mandatory_retirement_effective_date: '2026-08-20',
  });
  const plannedSeparation = activeServiceRecord(employee, {
    service_record_id: 32001,
    separation_cause: 'Transfer',
    separation_date: '2026-09-01',
  });
  const db = fakeDb([employee], [plannedSeparation]);

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.skipped, 1);
  assert.equal(db.rows.get(19).archived_at, null);
  assert.equal(db.rows.get(19).mandatory_retirement_effective_date, '2026-08-20');
  assert.deepEqual({ ...db.serviceRecords.get(32001) }, { ...plannedSeparation });
  assert.equal(db.state.audit.length, 0);
});

test('database failure rolls back the complete retirement transaction', async () => {
  const employee = official({
    employee_id: 20,
    mandatory_retirement_effective_date: '2026-08-20',
  });
  const openService = activeServiceRecord(employee, { service_record_id: 33001 });
  const db = fakeDb([employee], [openService], { failIds: [20] });

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.failed, 1);
  assert.equal(db.rows.get(20).archived_at, null);
  assert.equal(db.rows.get(20).mandatory_retirement_effective_date, '2026-08-20');
  assert.equal(db.serviceRecords.get(33001).date_to, null);
  assert.equal(db.serviceRecords.get(33001).separation_cause, null);
  assert.equal(db.state.audit.length, 0);
  assert.equal(db.state.system.length, 0);
});

test('plantilla historical assignment is preserved and vacancy becomes derived', async () => {
  const employee = official({
    employee_id: 21,
    mandatory_retirement_effective_date: '2026-08-27',
    official_employment_id: 9021,
    plantilla_id: 7021,
    appointment_id: 8021,
    step: 4,
  });
  const db = fakeDb([employee], [activeServiceRecord(employee, { service_record_id: 34001 })]);

  await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(db.rows.get(21).archived_at, ARCHIVED_AT);
  assert.deepEqual(db.appointments, [
    {
      official_employment_id: 9021,
      personnel_id: 21,
      plantilla_id: 7021,
      appointment_id: 8021,
      step: 4,
    },
  ]);
  assert.equal(db.appointments[0].plantilla_id, 7021, 'historical plantilla assignment remains');
  assert.equal(
    db.rows.get(21).archived_at,
    ARCHIVED_AT,
    'active-occupation queries exclude this archived official, leaving the plantilla vacant',
  );
});

test('repeated scheduler execution does not duplicate archive or audit entries', async () => {
  const employee = official({
    employee_id: 22,
    mandatory_retirement_effective_date: '2026-08-20',
  });
  const db = fakeDb([employee], [activeServiceRecord(employee, { service_record_id: 35001 })]);
  const logger = fakeLogger();

  const first = await processMandatoryRetirements({ db, now: NOW, logger });
  const second = await processMandatoryRetirements({ db, now: NOW, logger });
  const third = await processMandatoryRetirements({ db, now: NOW, logger });

  assert.equal(first.retired, 1);
  assert.equal(second.scanned, 0);
  assert.equal(third.scanned, 0);
  assert.equal(db.state.audit.length, 1);
  assert.equal(db.state.system.length, 1);
  assert.equal(db.serviceRecords.get(35001).separation_cause, RETIREMENT_CAUSE);
  assert.equal(db.rows.get(22).mandatory_retirement_effective_date, null);
});

test('one failing employee does not roll back another employee', async () => {
  const good = official({ employee_id: 23, mandatory_retirement_effective_date: '2026-08-20' });
  const failing = official({ employee_id: 24, mandatory_retirement_effective_date: '2026-08-20' });
  const db = fakeDb(
    [good, failing],
    [activeServiceRecord(good, { service_record_id: 36001 }), activeServiceRecord(failing, { service_record_id: 36002 })],
    { failIds: [24] },
  );

  const summary = await processMandatoryRetirements({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.retired, 1);
  assert.equal(summary.failed, 1);
  assert.equal(db.rows.get(23).archived_at, ARCHIVED_AT);
  assert.equal(db.serviceRecords.get(36001).separation_cause, RETIREMENT_CAUSE);
  assert.equal(db.rows.get(24).archived_at, null);
  assert.equal(db.serviceRecords.get(36002).date_to, null);
});
