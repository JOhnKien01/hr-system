// The TIN is stored in ONE canonical form: digits only. Whatever the client
// sends (with or without separators) must land in the database as digits, so
// the display format can be changed without touching the data.
//
// Run with:  node tests/tinStorage.test.js
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const app = require('../app');
const { pool } = require('../config/db');

<<<<<<< HEAD
const PORT = 5097;
=======
const PORT = 5098;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = 'tin-storage-check@hrsystem.local';
const PASSWORD = 'TinStore123!';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

function cookieOf(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  return raw.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
}

const created = [];
let cookie = null;

const server = app.listen(PORT, async () => {
  try {
    const hash = await bcrypt.hash(PASSWORD, 10);
    await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
    await pool.execute(
      "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'Tin Storage', ?, 'admin', 'active', 1)",
      [EMAIL, hash]
    );

    const login = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    cookie = cookieOf(login);
    test('login issues a session cookie', () => {
      assert.strictEqual(login.status, 200);
      assert.ok(cookie);
    });

    const post = (path, body) =>
      fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(body),
      });

    const put = (path, body) =>
      fetch(`${BASE}${path}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(body),
      });

    // 1. Create with a dashed TIN -> the database keeps the digits only.
    const createdRes = await post('/api/employees', {
      firstName: 'Tin',
      lastName: 'Storage',
      sex: 'Male',
      citizenship: 'Filipino',
      dateOfBirth: '1990-01-15',
      tinNumber: '123-456-789-012',
      employmentType: 'Contract',
      position: 'Tester',
      engagementDate: '2026-01-01',
      statusName: 'Job Order',
    });
    const createdBody = await createdRes.json();
    const id = createdBody.personnelId;
    if (id) created.push(id);
    test('create with a dashed TIN succeeds', () => {
      assert.strictEqual(createdRes.status, 201);
      assert.ok(id);
    });

    const [rows] = await pool.query('SELECT tin_number FROM personnel WHERE personnel_id = ?', [id]);
    test('the database stores the digits only', () => {
      assert.strictEqual(rows[0].tin_number, '123456789012');
    });

    // 2. The API answers with the canonical value; the display format is
    //    added by the frontend.
    const read = await fetch(`${BASE}/api/employees/contract/${id}`, {
      headers: { Cookie: cookie },
    });
    const record = await read.json();
    test('the API returns the canonical value', () => {
      assert.strictEqual(record.tin_id, '123456789012');
    });

    // 3. Update with a dashed TIN -> still digits in the database.
    const updated = await put(`/api/employees/contract/${id}`, {
      first_name: 'Tin',
      middle_name: '',
      last_name: 'Storage',
      sex: 'Male',
      date_of_birth: '1990-01-15',
      civil_status: '',
      citizenship: 'Filipino',
      tin_id: '987-654-321-098',
      email: '',
      contact_number: '',
      engagement_date: '2026-01-01',
      separation_date: '',
      employment_status_name: 'Job Order',
    });
    test('update with a dashed TIN succeeds', () => {
      assert.strictEqual(updated.status, 200);
    });

    const [rows2] = await pool.query('SELECT tin_number FROM personnel WHERE personnel_id = ?', [id]);
    test('the update stores the digits only', () => {
      assert.strictEqual(rows2[0].tin_number, '987654321098');
    });

    // 4. Re-saving the same digits must not duplicate or alter them.
    await put(`/api/employees/contract/${id}`, {
      first_name: 'Tin',
      middle_name: '',
      last_name: 'Storage',
      sex: 'Male',
      date_of_birth: '1990-01-15',
      civil_status: '',
      citizenship: 'Filipino',
      tin_id: '987-654-321-098',
      engagement_date: '2026-01-01',
      separation_date: '',
      employment_status_name: 'Job Order',
    });
    const [rows3] = await pool.query('SELECT tin_number FROM personnel WHERE personnel_id = ?', [id]);
    test('saving twice does not change the stored digits', () => {
      assert.strictEqual(rows3[0].tin_number, '987654321098');
    });
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    // Cleanup must run even when a step failed mid-flow; requests need the
    // session cookie (a bare fetch is a 401 and silently skips the delete).
    if (cookie) {
      for (const id of created) {
        await fetch(`${BASE}/api/employees/${id}/trash`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: '{}',
        });
        await fetch(`${BASE}/api/employees/${id}/permanent`, { method: 'DELETE', headers: { Cookie: cookie } });
      }
    }
    await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
    await pool.end();
    server.close();
    console.log(`\n${passed} passed`);
    process.exit(process.exitCode || 0);
  }
});
