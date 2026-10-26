// Backend request validation for the personnel fields that changed:
//   • Civil status is optional (personnel.civil_status is nullable).
//   • TIN is digits only, exactly 12 digits (separators allowed in display).
//
// The rules live in middleware/validators.js; this file runs them the same
// way the route does (chain by chain, then collect the errors).
//
// Run with:  node tests/tinCivilStatusValidation.test.js
const assert = require('node:assert');
const { validationResult } = require('express-validator');
const {
  createEmployeeRules,
  updateEmployeeRules,
  updateContractEmployeeRules,
} = require('../middleware/validators');

// Runs an express-validator rule list against a body and returns the
// collected errors as a { field: message } map.
async function runRules(rules, body, params = {}) {
  const req = { body: { ...body }, params: { ...params }, method: 'POST', path: '/' };
  const res = {};
  for (const middleware of rules) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => middleware(req, res, () => resolve()));
  }
  const errors = {};
  for (const err of validationResult(req).array()) {
    const field = err.path || err.param;
    if (!errors[field]) errors[field] = err.msg;
  }
  return errors;
}

// A body that passes every other rule, so each test can vary one field.
const validEmployee = {
  firstName: 'Juan',
  lastName: 'Dela Cruz',
  sex: 'Male',
  citizenship: 'Filipino',
  dateOfBirth: '1990-01-15',
  tin: '123456789012',
  plantillaId: 1,
};

const validOfficial = {
  first_name: 'Juan',
  middle_name: '',
  last_name: 'Dela Cruz',
  sex: 'Male',
  citizenship_code: 'Filipino',
  date_of_birth: '1990-01-15',
  tin: '123456789012',
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

(async () => {
  console.log('createEmployeeRules');

  await test('accepts a payload without a civil status', async () => {
    const errors = await runRules(createEmployeeRules, validEmployee);
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts an empty civil status', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      civilStatus: '',
    });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects an unknown civil status', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      civilStatus: 'Complicated',
    });
    assert.ok(errors.civilStatus, 'civilStatus should have an error');
  });

  await test('accepts a 12-digit TIN', async () => {
    const errors = await runRules(createEmployeeRules, validEmployee);
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects a TIN shorter than 12 digits', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      tin: '12345',
    });
    assert.ok(errors.tin, 'tin should have an error');
  });

  await test('rejects a TIN of 13 digits', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      tin: '1234567890123',
    });
    assert.ok(errors.tin, 'tin should have an error');
  });

  await test('rejects a TIN of 16 digits', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      tin: '1234567890123456',
    });
    assert.ok(errors.tin, 'tin should have an error');
  });

  await test('rejects a TIN with letters', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      tin: '12345abc',
    });
    assert.ok(errors.tin, 'tin should have an error');
  });

  await test('rejects a TIN of 16 digits with dashes', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      tin: '123-456-789-012-345-6',
    });
    assert.ok(errors.tin, 'tin should have an error');
  });

  console.log('updateEmployeeRules');

  await test('accepts a payload without a civil status', async () => {
    const errors = await runRules(updateEmployeeRules, validOfficial, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects a TIN of 16 digits', async () => {
    const errors = await runRules(updateEmployeeRules, {
      ...validOfficial,
      tin: '1234567890123456',
    }, { id: '1' });
    assert.ok(errors.tin, 'tin should have an error');
  });

  console.log('updateContractEmployeeRules');

  await test('accepts a contract payload without a civil status', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      civil_status: '',
      tin_id: '123456789012',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects a contract civil status outside the allowlist', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      civil_status: 'Complicated',
    }, { id: '1' });
    assert.ok(errors.civil_status, 'civil_status should have an error');
  });

  await test('rejects a contract TIN of 16 digits', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      tin_id: '1234567890123456',
    }, { id: '1' });
    assert.ok(errors.tin_id, 'tin_id should have an error');
  });

  await test('accepts a contract TIN stored with dashes', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      tin_id: '123-456-789-012',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects a non-numeric contract id', async () => {
    const errors = await runRules(updateContractEmployeeRules, {}, { id: 'abc' });
    assert.ok(errors.id, 'id should have an error');
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
