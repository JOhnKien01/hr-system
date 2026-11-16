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

  // A complete payload as the contract profile sends it (whole-record save).
  const validContract = {
    first_name: 'Maria',
    middle_name: '',
    last_name: 'Santos',
    sex: 'Female',
    date_of_birth: '1990-05-15',
    civil_status: 'Married',
    citizenship: 'Filipino',
    tin_id: '123456789012',
    email: 'maria@example.com',
    contact_number: '+639171234567',
    engagement_date: '2026-01-05',
    separation_date: '2026-12-31',
    separation_cause: 'Did Not Renew Contract',
    position: 'Administrative Aide',
    eligibility: 'Career Service Professional',
  };

  await test('accepts a complete contract payload', async () => {
    const errors = await runRules(updateContractEmployeeRules, validContract, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts the blank optional values a whole-record save sends', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      sex: '',
      date_of_birth: '',
      civil_status: '',
      citizenship: '',
      email: '',
      contact_number: '',
      separation_cause: '',
      eligibility: '',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts a single-field contract edit', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      separation_date: '2027-03-15',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects an invalid contract email', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      email: 'maria.example.com',
    }, { id: '1' });
    assert.ok(errors.email, 'email should have an error');
  });

  await test('rejects an overlong contract email', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      email: `${'a'.repeat(245)}@example.com`,
    }, { id: '1' });
    assert.ok(errors.email, 'email should have an error');
  });

  await test('rejects a malformed contract mobile number', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      contact_number: '09171234567',
    }, { id: '1' });
    assert.ok(errors.contact_number, 'contact_number should have an error');
  });

  await test('rejects a future contract date of birth', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      date_of_birth: '2999-01-01',
    }, { id: '1' });
    assert.ok(errors.date_of_birth, 'date_of_birth should have an error');
  });

  await test('rejects a blank contract first name', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      first_name: '   ',
    }, { id: '1' });
    assert.ok(errors.first_name, 'first_name should have an error');
  });

  await test('rejects an invalid contract sex', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      sex: 'Unknown',
    }, { id: '1' });
    assert.ok(errors.sex, 'sex should have an error');
  });

  await test('rejects an invalid contract citizenship', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      citizenship: 'Martian',
    }, { id: '1' });
    assert.ok(errors.citizenship, 'citizenship should have an error');
  });

  await test('rejects an impossible contract separation date', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      separation_date: '2026-02-30',
    }, { id: '1' });
    assert.ok(errors.separation_date, 'separation_date should have an error');
  });

  await test('rejects an overlong contract eligibility', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      eligibility: 'E'.repeat(151),
    }, { id: '1' });
    assert.ok(errors.eligibility, 'eligibility should have an error');
  });

  await test('rejects an overlong contract separation cause', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      separation_cause: 'C'.repeat(256),
    }, { id: '1' });
    assert.ok(errors.separation_cause, 'separation_cause should have an error');
  });

  await test('accepts a create payload with a maiden name', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      maidenLastName: 'Dela Cruz',
    });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects a create payload with a malformed maiden name', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      maidenLastName: 'Dela123',
    });
    assert.ok(errors.maidenLastName, 'maidenLastName should have an error');
  });

  await test('accepts an official update with a maiden name', async () => {
    const errors = await runRules(updateEmployeeRules, {
      ...validOfficial,
      maiden_name: 'Dela Cruz',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts a contract payload with a maiden name', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      maiden_name: 'Dela Cruz',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts a create payload with a birthplace', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      birthplace: 'Davao City',
    });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts an empty create payload birthplace', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      birthplace: '',
    });
    assert.deepStrictEqual(errors, {});
  });

  await test('rejects an overlong create payload birthplace', async () => {
    const errors = await runRules(createEmployeeRules, {
      ...validEmployee,
      birthplace: 'A'.repeat(256),
    });
    assert.ok(errors.birthplace, 'birthplace should have an error');
  });

  await test('accepts an official update with a birthplace', async () => {
    const errors = await runRules(updateEmployeeRules, {
      ...validOfficial,
      birthplace: 'Davao City',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  await test('accepts a contract payload with a birthplace', async () => {
    const errors = await runRules(updateContractEmployeeRules, {
      ...validContract,
      birthplace: 'Davao City',
    }, { id: '1' });
    assert.deepStrictEqual(errors, {});
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
