// Personnel tags — DB-backed API test.
//
// Run with ENV_FILE=.env.test from backend/ (targets the disposable hris_test
// schema). Refuses to run against any other database name.
//
// Covers: tag CRUD + validation (name 1..30, duplicate ignore-case, HEX color),
// role permission defaults, assign/unassign (bulk, duplicates, unknown ids),
// tags attached to list rows when tags.view is held, match-all tag filter, and
// CASCADE cleanup when a tag or personnel row is deleted.
const assert = require('node:assert/strict');
const { test, after } = require('node:test');

require('../config/db');
if ((process.env.DB_NAME || '') !== 'hris_test') {
  console.error(
    `Refusing to run personnelTags.test.js against DB_NAME="${process.env.DB_NAME || ''}". ` +
    'Run with ENV_FILE=.env.test (hris_test only).'
  );
  process.exit(1);
}

const pool = require('../config/db').pool;
const tagController = require('../controllers/tagController');
const employeeController = require('../controllers/employeeController');
const { attachTags } = require('../utils/personnelTags');
const { defaultPermissions, hasPermission } = require('../utils/permissions');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function makeReq({ user = null, permissions = null, params = {}, body = {}, query = {} } = {}) {
  return { user, permissions, params, body, query };
}

async function call(handler, req) {
  const res = mockRes();
  await handler(req, res);
  return res;
}

test('tag permission defaults: users create/apply, admins edit/delete', () => {
  const user = defaultPermissions('user');
  const admin = defaultPermissions('admin');
  assert.equal(hasPermission(user, 'tags', 'view'), true);
  assert.equal(hasPermission(user, 'tags', 'create'), true);
  assert.equal(hasPermission(user, 'tags', 'assign'), true);
  assert.equal(hasPermission(user, 'tags', 'edit'), false);
  assert.equal(hasPermission(user, 'tags', 'delete'), false);
  assert.equal(hasPermission(admin, 'tags', 'edit'), true);
  assert.equal(hasPermission(admin, 'tags', 'delete'), true);
});

test('personnel tags API flow (hris_test)', async (t) => {
  const userPerms = defaultPermissions('user');
  const adminPerms = defaultPermissions('admin');

  const [[userRow]] = await pool.query('SELECT id FROM users ORDER BY id LIMIT 1');
  const actorId = userRow ? userRow.id : null;
  const actorReq = { user: { id: actorId, role: 'user' }, permissions: userPerms };

  const tempIds = [];
  const tagIds = [];
  let officialId = null;

  try {
    // Two throwaway personnel rows for this test.
    const [ins] = await pool.query(
      `INSERT INTO personnel (first_name, last_name, employment_type)
       VALUES ('__tags_test__', 'One', 'Official'), ('__tags_test__', 'Two', 'Contract')`
    );
    const firstId = ins.insertId;
    const secondId = ins.insertId + 1;
    tempIds.push(firstId, secondId);

    // --- create + validation ---
    const created = await call(tagController.createTag, makeReq({
      ...actorReq,
      body: { name: '  Test tag 1  ', color: '#123abc' },
    }));
    assert.equal(created.statusCode, 201);
    assert.equal(created.body.tag.name, 'Test tag 1');
    assert.equal(created.body.tag.color, '#123ABC');
    const tagA = created.body.tag.tag_id;
    tagIds.push(tagA);

    const badName = await call(tagController.createTag, makeReq({ ...actorReq, body: { name: '   ' } }));
    assert.equal(badName.statusCode, 400);
    assert.ok(badName.body.fields.name);

    const tooLong = await call(tagController.createTag, makeReq({ ...actorReq, body: { name: 'x'.repeat(31) } }));
    assert.equal(tooLong.statusCode, 400);
    assert.ok(tooLong.body.fields.name);

    const badColor = await call(tagController.createTag, makeReq({
      ...actorReq,
      body: { name: 'Bad color', color: 'red' },
    }));
    assert.equal(badColor.statusCode, 400);
    assert.ok(badColor.body.fields.color);

    const dup = await call(tagController.createTag, makeReq({
      ...actorReq,
      body: { name: 'TEST TAG 1', color: '#123456' },
    }));
    assert.equal(dup.statusCode, 409);

    const createdB = await call(tagController.createTag, makeReq({
      ...actorReq,
      body: { name: 'Test tag 2', color: '#10B981' },
    }));
    assert.equal(createdB.statusCode, 201);
    const tagB = createdB.body.tag.tag_id;
    tagIds.push(tagB);

    // Default color when none is sent.
    const createdDefault = await call(tagController.createTag, makeReq({
      ...actorReq,
      body: { name: 'Test tag 3' },
    }));
    assert.equal(createdDefault.statusCode, 201);
    assert.equal(createdDefault.body.tag.color, '#3B82F6');
    const tagC = createdDefault.body.tag.tag_id;
    tagIds.push(tagC);
    await call(tagController.deleteTag, makeReq({ ...actorReq, params: { id: String(tagC) } }));

    // --- list ---
    const listViewer = makeReq({ user: { id: actorId }, permissions: userPerms });
    const listed = await call(tagController.listTags, listViewer);
    assert.equal(listed.statusCode, 200);
    const names = listed.body.data.map((row) => row.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
    assert.ok(names.includes('Test tag 1'));
    assert.ok(names.includes('Test tag 2'));

    // --- assign / unassign ---
    const assigned = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: [firstId, secondId, firstId] },
    }));
    assert.equal(assigned.statusCode, 200);
    assert.equal(assigned.body.assigned, 2);

    const assignedAgain = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: [firstId] },
    }));
    assert.equal(assignedAgain.statusCode, 200);
    assert.equal(assignedAgain.body.assigned, 0);

    const assignedB = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagB) },
      body: { personnel_ids: [firstId] },
    }));
    assert.equal(assignedB.statusCode, 200);
    assert.equal(assignedB.body.assigned, 1);

    const unknownRecord = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: [999999999] },
    }));
    assert.equal(unknownRecord.statusCode, 400);

    const badBody = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: 'not-an-array' },
    }));
    assert.equal(badBody.statusCode, 400);

    const tooMany = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: Array.from({ length: 501 }, (_, i) => i + 1) },
    }));
    assert.equal(tooMany.statusCode, 400);

    const missingTag = await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: '999999999' },
      body: { personnel_ids: [firstId] },
    }));
    assert.equal(missingTag.statusCode, 404);

    // --- attachTags gate + payload ---
    const rows = [{ employee_id: firstId }, { employee_id: secondId }];
    await attachTags(rows, makeReq({ user: { id: actorId }, permissions: userPerms }));
    assert.deepEqual(rows[0].tags.map((x) => x.name), ['Test tag 1', 'Test tag 2']);
    assert.deepEqual(rows[0].tags.map((x) => x.color), ['#123ABC', '#10B981']);
    assert.deepEqual(rows[1].tags.map((x) => x.name), ['Test tag 1']);

    const rowsNoView = [{ employee_id: firstId }];
    await attachTags(rowsNoView, makeReq({ user: { id: actorId }, permissions: { ...userPerms, tags: { view: false } } }));
    assert.equal(rowsNoView[0].tags, undefined);

    // --- employee list includes tags + match-all filter ---
    const [[official]] = await pool.query(
      `SELECT p.personnel_id FROM personnel p
       JOIN official_employment oe ON oe.personnel_id = p.personnel_id
       WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
       ORDER BY p.personnel_id LIMIT 1`
    );
    if (official) {
      officialId = official.personnel_id;

      const listReq = (tags) => makeReq({
        user: { id: actorId, role: 'user' },
        permissions: userPerms,
        query: { tags, limit: '100', offset: '0' },
      });

      // Only tagA on the official record: tagA matches, tagA+tagB does not.
      await call(tagController.assignTag, makeReq({
        ...actorReq,
        params: { id: String(tagA) },
        body: { personnel_ids: [officialId] },
      }));

      const listA = await call(employeeController.getAllEmployees, listReq(String(tagA)));
      assert.equal(listA.statusCode, 200);
      const rowA = listA.body.data.find((row) => row.employee_id === officialId);
      assert.ok(rowA, 'official record appears when filtered by its tag');
      assert.deepEqual(rowA.tags.map((x) => x.name), ['Test tag 1']);

      const listBothBefore = await call(employeeController.getAllEmployees, listReq(`${tagA},${tagB}`));
      assert.equal(listBothBefore.statusCode, 200);
      assert.equal(
        listBothBefore.body.data.some((row) => row.employee_id === officialId),
        false,
        'match-all filter excludes a record with only one of the tags'
      );

      await call(tagController.assignTag, makeReq({
        ...actorReq,
        params: { id: String(tagB) },
        body: { personnel_ids: [officialId] },
      }));

      const listBothAfter = await call(employeeController.getAllEmployees, listReq(`${tagA},${tagB}`));
      assert.equal(listBothAfter.statusCode, 200);
      const rowBoth = listBothAfter.body.data.find((row) => row.employee_id === officialId);
      assert.ok(rowBoth, 'match-all filter includes a record with both tags');
      assert.deepEqual(rowBoth.tags.map((x) => x.name), ['Test tag 1', 'Test tag 2']);
    } else {
      t.diagnostic('No active official employee in hris_test; skipped list/filter checks.');
    }

    // --- update (rename/recolor) ---
    const adminReq = { user: { id: actorId, role: 'admin' }, permissions: adminPerms };
    const updated = await call(tagController.updateTag, makeReq({
      ...adminReq,
      params: { id: String(tagB) },
      body: { name: 'Renamed tag', color: '#abcdef' },
    }));
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.body.tag.name, 'Renamed tag');
    assert.equal(updated.body.tag.color, '#ABCDEF');

    const badUpdateColor = await call(tagController.updateTag, makeReq({
      ...adminReq,
      params: { id: String(tagB) },
      body: { color: '#12' },
    }));
    assert.equal(badUpdateColor.statusCode, 400);

    const duplicateUpdate = await call(tagController.updateTag, makeReq({
      ...adminReq,
      params: { id: String(tagB) },
      body: { name: 'test TAG 1' },
    }));
    assert.equal(duplicateUpdate.statusCode, 409);

    const missingUpdate = await call(tagController.updateTag, makeReq({
      ...adminReq,
      params: { id: '999999999' },
      body: { name: 'Nope' },
    }));
    assert.equal(missingUpdate.statusCode, 404);

    // --- unassign ---
    const unassigned = await call(tagController.unassignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: [secondId] },
    }));
    assert.equal(unassigned.statusCode, 200);
    assert.equal(unassigned.body.removed, 1);

    const afterUnassign = [{ employee_id: secondId }];
    await attachTags(afterUnassign, makeReq({ user: { id: actorId }, permissions: userPerms }));
    assert.deepEqual(afterUnassign[0].tags.map((x) => x.name), []);

    // --- delete tag cascades links ---
    const deleted = await call(tagController.deleteTag, makeReq({
      ...adminReq,
      params: { id: String(tagB) },
    }));
    assert.equal(deleted.statusCode, 200);
    tagIds.splice(tagIds.indexOf(tagB), 1);
    const [[linkCount]] = await pool.query(
      'SELECT COUNT(*) AS n FROM personnel_tags WHERE tag_id = ?',
      [tagB]
    );
    assert.equal(Number(linkCount.n), 0);

    const deleteMissing = await call(tagController.deleteTag, makeReq({
      ...adminReq,
      params: { id: String(tagB) },
    }));
    assert.equal(deleteMissing.statusCode, 404);

    // --- personnel delete cascades links ---
    await call(tagController.assignTag, makeReq({
      ...actorReq,
      params: { id: String(tagA) },
      body: { personnel_ids: [secondId] },
    }));
    await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [secondId]);
    tempIds.splice(tempIds.indexOf(secondId), 1);
    const [[afterPersonnelDelete]] = await pool.query(
      'SELECT COUNT(*) AS n FROM personnel_tags WHERE personnel_id = ?',
      [secondId]
    );
    assert.equal(Number(afterPersonnelDelete.n), 0);
  } finally {
    // Clean up this test's own rows and links only (never office data).
    if (officialId) {
      await pool.query(
        'DELETE FROM personnel_tags WHERE personnel_id = ? AND tag_id IN (?)',
        [officialId, tagIds.length ? tagIds : [-1]]
      );
    }
    if (tagIds.length) {
      await pool.query('DELETE FROM personnel_tags WHERE tag_id IN (?)', [tagIds]);
      await pool.query('DELETE FROM tags WHERE tag_id IN (?)', [tagIds]);
    }
    if (tempIds.length) {
      await pool.query('DELETE FROM personnel WHERE personnel_id IN (?)', [tempIds]);
    }
    await pool.query("DELETE FROM tags WHERE name LIKE 'Test tag%' OR name = 'Renamed tag'");
  }
});

after(async () => {
  await pool.end();
});
