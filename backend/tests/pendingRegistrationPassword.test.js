// Pending-registration password ownership.
//
// Re-registering an address that is still pending_verification must REPLACE the
// stored password hash. Otherwise the first registrant (who never proved they
// own the inbox) chooses the password that the mailbox owner activates when
// they enter the PIN — a full account takeover from just a known address.
//
// The test drives the real registerForAddress helper with a stub pool and
// mailer, so it checks the SQL parameters (an actual bcrypt hash of the newly
// submitted password) and the user-facing message.
//
// Run with:  node tests/pendingRegistrationPassword.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');

const NEW_PASSWORD = 'VictimPass1!';
const EMAIL = 'pending.user@dotr.gov.ph';

let pendingRow = null;
let updates = [];
let sent = true;
let sendReason = 'send_failed';

const fakePool = {
  async execute(sql, params = []) {
    if (sql.startsWith('SELECT id, status, email_verified, verification_resend_count')) {
      return [pendingRow ? [{ ...pendingRow }] : []];
    }
    if (sql.includes('DATE_SUB(NOW(), INTERVAL 60 SECOND)')) {
      return [[{ ok: 1 }]];
    }
    if (sql.startsWith('UPDATE users SET password_hash = ?')) {
      updates.push({ sql, params });
      return [{ affectedRows: 1 }];
    }
    // First-run bootstrap claim: the fixture always has an existing account,
    // so it must never promote.
    if (sql.includes("SET role = 'admin'")) {
      return [{ affectedRows: 0 }];
    }
    return [{ affectedRows: 1 }];
  },
};

// auth.js pulls the pool and mailer at import time; replace both before the
// module is first required, then restore the loader.
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/mailer') {
    return {
      sendVerificationPin: async () => ({ sent, reason: sendReason }),
      sendResetEmail: async () => ({ sent, reason: sendReason }),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { registerForAddress } = require('../middleware/auth');
Module._load = originalLoad;

function reset({ resendCount = 0, status = 'pending_verification', verified = 0, lastSentAt = null } = {}) {
  pendingRow = {
    id: 42,
    status,
    email_verified: verified,
    verification_resend_count: resendCount,
    verification_last_sent_at: lastSentAt,
  };
  updates = [];
  sent = true;
  sendReason = 'send_failed';
}

test('pending re-registration stores a hash of the newly submitted password', async () => {
  reset();

  const result = await registerForAddress({ normalizedEmail: EMAIL, name: 'Pending User', password: NEW_PASSWORD });

  assert.equal(result.status, 200);
  assert.match(result.body.message, /password was updated/i);

  assert.equal(updates.length, 1, 'one UPDATE must carry the new PIN and password');
  const { sql, params } = updates[0];
  assert.match(sql, /password_hash\s*=\s*\?/);
  assert.equal(params.length, 3, 'password hash, PIN hash, user id');
  assert.equal(params[2], 42);

  // The stored value must be a bcrypt hash of THIS submission, not of the
  // password chosen by whoever registered first.
  assert.equal(await bcrypt.compare(NEW_PASSWORD, params[0]), true);
  assert.equal(await bcrypt.compare('AttackerPass1!', params[0]), false);
});

test('a failed PIN delivery still records the password replacement', async () => {
  reset();
  sent = false;
  sendReason = 'auth_failed';

  const result = await registerForAddress({ normalizedEmail: EMAIL, name: 'Pending User', password: NEW_PASSWORD });

  assert.equal(result.status, 503);
  assert.match(result.body.message, /password was updated/i);
  assert.equal(result.body.emailSent, false);
  assert.equal(updates.length, 1);
});

test('a verified/active account is never modified', async () => {
  reset({ status: 'active', verified: 1 });

  const result = await registerForAddress({ normalizedEmail: EMAIL, name: 'Pending User', password: NEW_PASSWORD });

  assert.equal(result.status, 409);
  assert.equal(updates.length, 0);
});

test('a rate-limited retry leaves the stored password alone', async () => {
  reset({ resendCount: 5 });

  const result = await registerForAddress({ normalizedEmail: EMAIL, name: 'Pending User', password: NEW_PASSWORD });

  assert.equal(result.status, 429);
  assert.equal(updates.length, 0);
});
