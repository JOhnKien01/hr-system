// First-run administrator bootstrap.
//
// A fresh installation has no users and usually no SMTP configuration, so the
// first registration must become an active administrator without the email
// PIN; every later registration keeps the normal verified flow. The bootstrap
// claim is a conditional UPDATE, so an installation that already has an active
// account can never be promoted by a new signup.
//
// Run with:  node tests/firstAdminBootstrap.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');

const EMAIL = 'first.admin@dotr.gov.ph';
const PASSWORD = 'FirstAdmin1!';

let activeUsers = 0;
let inserts = [];
let claimCalls = [];
let mails = [];

const fakePool = {
  async execute(sql, params = []) {
    if (sql.startsWith('SELECT id, status, email_verified, verification_resend_count')) {
      return [[]];
    }
    if (sql.startsWith('INSERT INTO users')) {
      inserts.push({ sql, params });
      return [{ insertId: 7 }];
    }
    if (sql.includes("SET role = 'admin'")) {
      claimCalls.push({ sql, params });
      return [{ affectedRows: activeUsers === 0 ? 1 : 0 }];
    }
    return [{ affectedRows: 1 }];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/mailer') {
    return {
      sendVerificationPin: async (args) => {
        mails.push(args);
        return { sent: true };
      },
      sendResetEmail: async () => ({ sent: true }),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { registerForAddress } = require('../middleware/auth');
Module._load = originalLoad;

function reset() {
  activeUsers = 0;
  inserts = [];
  claimCalls = [];
  mails = [];
}

test('the first registration on an empty database becomes an active admin without a PIN', async () => {
  reset();

  const result = await registerForAddress({
    normalizedEmail: EMAIL,
    name: 'First Admin',
    password: PASSWORD,
    firstName: 'First',
    lastName: 'Admin',
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.bootstrapAdmin, true);
  assert.match(result.body.message, /administrator account created/i);

  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].params[0], EMAIL);
  assert.equal(await bcrypt.compare(PASSWORD, inserts[0].params[4]), true, 'the submitted password is stored');

  assert.equal(claimCalls.length, 1, 'the first user is claimed as admin');
  assert.deepEqual(claimCalls[0].params, [7]);
  assert.equal(mails.length, 0, 'no verification PIN is sent');
});

test('an existing active account keeps a new registration pending and verified by email', async () => {
  reset();
  activeUsers = 1;

  const result = await registerForAddress({
    normalizedEmail: 'second.user@dotr.gov.ph',
    name: 'Second User',
    password: PASSWORD,
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.bootstrapAdmin, undefined);
  assert.equal(result.body.pending, true);
  assert.equal(claimCalls.length, 1, 'the claim is attempted');
  assert.equal(mails.length, 1, 'the normal PIN email is sent');
});
