// Permission enforcement end-to-end check.
//
// Verifies that:
//   1. The admin permission endpoints (GET/PUT /api/admin/users/:id/permissions)
//      work and persist overrides.
//   2. A removed permission (employees.delete) makes a gated endpoint
//      (POST /api/employees/state/trash) answer 403, and restoring it lets the
//      request through (no longer 403).
//
// Run with:  ENV_FILE=.env.test node tests/permissionEnforcement.test.js
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const app = require('../app');

const PORT = 5097;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN_EMAIL = 'perm-enforce-admin@hrsystem.local';
const USER_EMAIL = 'perm-enforce-user@hrsystem.local';
const PASSWORD = 'PermEnforce123!';
const PASSCODE = 'Secret123';

let passed = 0;
function test(name, cond, extra = '') {
  if (cond) { passed += 1; console.log(`  ok - ${name}`); }
  else { console.error(`  FAIL - ${name} ${extra}`); process.exitCode = 1; }
}

function cookieOf(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  return raw.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
}

async function jfetch(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}

const server = app.listen(PORT, async () => {
  const { pool } = require('../config/db');
  let adminCookie = '';
  let userCookie = '';
  let userId = null;
  try {
    // ── seed users ────────────────────────────────────────────────────────
    const hash = await bcrypt.hash(PASSWORD, 10);
    const pcHash = await bcrypt.hash(PASSCODE, 4);
    await pool.execute('DELETE FROM users WHERE email IN (?, ?)', [ADMIN_EMAIL, USER_EMAIL]);
    await pool.execute('DELETE FROM user_permissions WHERE user_id IN (SELECT id FROM users WHERE email IN (?, ?))', [ADMIN_EMAIL, USER_EMAIL]);
    await pool.execute(
      "INSERT INTO users (email, name, password_hash, role, status, email_verified, security_passcode_hash) VALUES (?, 'Perm Admin', ?, 'admin', 'active', 1, ?)",
      [ADMIN_EMAIL, hash, pcHash]
    );
    await pool.execute(
      "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'Perm User', ?, 'user', 'active', 1)",
      [USER_EMAIL, hash]
    );
    const [[u]] = await pool.execute('SELECT id FROM users WHERE email = ?', [USER_EMAIL]);
    userId = u.id;

    // ── login both ────────────────────────────────────────────────────────
    const aLoginRes = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD }) });
    const aLogin = { status: aLoginRes.status, data: await aLoginRes.json() };
    test('admin login → 200', aLogin.status === 200);
    adminCookie = cookieOf(aLoginRes);

    const uLoginRes = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: USER_EMAIL, password: PASSWORD }) });
    const uLogin = { status: uLoginRes.status, data: await uLoginRes.json() };
    test('user login → 200', uLogin.status === 200);
    userCookie = cookieOf(uLoginRes);

<<<<<<< HEAD
=======
    // ── backup endpoints are admin-only ───────────────────────────────────
    const backupDenied = await jfetch('/api/backups', { cookie: userCookie });
    test('non-admin cannot list backups → 403', backupDenied.status === 403, `got ${backupDenied.status}`);
    const cloudDenied = await jfetch('/api/backups/cloud/status', { cookie: userCookie });
    test('non-admin cannot read Drive status → 403', cloudDenied.status === 403, `got ${cloudDenied.status}`);
    const backupGuest = await jfetch('/api/backups');
    test('signed-out cannot list backups → 401', backupGuest.status === 401, `got ${backupGuest.status}`);
    const backupAdmin = await jfetch('/api/backups', { cookie: adminCookie });
    test('admin can list backups → 200', backupAdmin.status === 200, `got ${backupAdmin.status}`);

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    // ── admin GET permissions ─────────────────────────────────────────────
    const getPerms = await jfetch(`/api/admin/users/${userId}/permissions`, { cookie: adminCookie });
    test('GET permissions → 200', getPerms.status === 200);
    test('GET permissions returns modules', !!getPerms.data?.modules?.employees);
    test('GET permissions returns permissions object', !!getPerms.data?.permissions?.employees);

    // ── revoke employees.delete via DB override ───────────────────────────
    await pool.execute(
      'INSERT INTO user_permissions (user_id, module, action, allowed) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE allowed = VALUES(allowed)',
      [userId, 'employees', 'delete', 0]
    );

    // ── enforcement: should be 403 ────────────────────────────────────────
    const denied = await jfetch('/api/employees/state/trash', { method: 'POST', cookie: userCookie, body: { ids: [] } });
    test('revoked delete → trash endpoint 403', denied.status === 403, `got ${denied.status} ${JSON.stringify(denied.data)}`);

    // ── grant back via admin PUT ──────────────────────────────────────────
    // first set the override to allowed in DB directly (PUT is passcode-gated)
    await pool.execute('DELETE FROM user_permissions WHERE user_id = ? AND module = ? AND action = ?', [userId, 'employees', 'delete']);
    // now default (full for user role) applies → not 403
    const allowed = await jfetch('/api/employees/state/trash', { method: 'POST', cookie: userCookie, body: { ids: [] } });
    test('granted delete → trash endpoint no longer 403', allowed.status !== 403, `got ${allowed.status} ${JSON.stringify(allowed.data)}`);

    // ── admin PUT persists an override ────────────────────────────────────
    // restrict again through the API with passcode
    const perms = getPerms.data.permissions;
    perms.employees.delete = false;
    const putRes = await jfetch(`/api/admin/users/${userId}/permissions`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { permissions: perms, passcode: PASSCODE },
    });
    test('PUT permissions → 200', putRes.status === 200, `got ${putRes.status} ${JSON.stringify(putRes.data)}`);

    const [rows] = await pool.execute(
      'SELECT allowed FROM user_permissions WHERE user_id = ? AND module = ? AND action = ?',
      [userId, 'employees', 'delete']
    );
    test('PUT persisted override row', rows.length === 1 && Number(rows[0].allowed) === 0, JSON.stringify(rows));

    // enforcement again
    const denied2 = await jfetch('/api/employees/state/trash', { method: 'POST', cookie: userCookie, body: { ids: [] } });
    test('after PUT revoke → 403', denied2.status === 403, `got ${denied2.status}`);

    // ── admin GET reflects module/page structure ──────────────────────────
    const getPerms2 = await jfetch(`/api/admin/users/${userId}/permissions`, { cookie: adminCookie });
    const pages = getPerms2.data?.modules?.employees?.pages || [];
    const labels = pages.map((p) => p.label);
    test('employees module has Archive & Trash Bin page', labels.includes('Archive & Trash Bin'), JSON.stringify(labels));

  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await pool.execute('DELETE FROM user_permissions WHERE user_id = ?', [userId]).catch(() => {});
    await pool.execute('DELETE FROM users WHERE email IN (?, ?)', [ADMIN_EMAIL, USER_EMAIL]);
    await pool.end();
    server.close();
    console.log(`\n${passed} passed`);
    process.exit(process.exitCode || 0);
  }
});
