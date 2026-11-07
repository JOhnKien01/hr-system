const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createNotification,
  getNotifications,
  getArchivedNotifications,
  getNotificationCounts,
  ensureUserNotification,
  markAsRead,
  markAsUnread,
  archiveNotification,
  restoreNotification,
  markAllAsRead,
} = require('../utils/notificationService');

// Strings matched against a normalized (whitespace-ch) SQL string.
function normalize(sql) {
  return String(sql).replace(/\s+/g, ' ').trim().toLowerCase();
}

function makeDb(handlers) {
  const queries = [];
  return {
    queries,
    async query(sql, values = []) {
      const entry = { sql: normalize(sql), values };
      queries.push(entry);
      for (const [needle, respond] of handlers) {
        if (entry.sql.includes(needle)) return respond(values, entry);
      }
      return [{}, []];
    },
  };
}

const JOINED_ROWS = [
  { notification_id: 7, type: 'birthday', title: 'T', description: 'D', message: 'D', created_at: new Date('2026-11-01T10:00:00Z'), read_at: null, archived_at: null },
];

test('createNotification keeps the INSERT contract and fans out one recipient row per active user', async () => {
  let fanoutArgs = null;
  const db = makeDb([
    ['insert into notifications', (values) => [{ insertId: 42 }, []]],
    ['insert ignore into user_notifications', (values) => {
      fanoutArgs = values;
      return [{ affectedRows: 3 }, []];
    }],
  ]);

  const result = await createNotification({
    title: 'Title here',
    description: 'Birthday description',
    type: 'birthday',
    db,
  });

  assert.equal(result.notification_id, 42);
  // Insert shape asserted by callers: values[3] is the description column.
  const insert = db.queries.find((q) => q.sql.includes('insert into notifications'));
  assert.equal(insert.values[3], 'Birthday description');
  // Fan-out happens after the event insert, scoped to active users, bound to
  // the new notification's id.
  assert.ok(fanoutArgs, 'fan-out INSERT must run');
  assert.deepEqual(fanoutArgs, [42]);
  const fanout = db.queries.find((q) => q.sql.includes('insert ignore into user_notifications'));
  assert.ok(fanout.sql.includes("select ?, id from users where status = 'active'"));
});

test('a duplicate (dedup) notification is a no-op and does not fan out', async () => {
  const db = makeDb([
    ['insert into notifications', () => {
      const err = new Error('Duplicate entry for key uq_notifications_dedup_key');
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }],
  ]);
  const result = await createNotification({ title: 'T', description: 'D', dedupKey: 'k', db });
  assert.deepEqual(result, { notification_id: null, duplicate: true });
  assert.equal(db.queries.filter((q) => q.sql.includes('user_notifications')).length, 0);
});

test('the active inbox is scoped to one user, non-archived, newest first', async () => {
  const db = makeDb([['join notifications', () => [JOINED_ROWS, []]]]);
  const rows = await getNotifications({ userId: 12, limit: 50, offset: 0, db });
  assert.equal(rows.length, 1);
  const select = db.queries.find((q) => q.sql.startsWith('select n.*'));
  assert.ok(select.sql.includes('where un.user_id = ? and un.archived_at is null'));
  assert.ok(select.sql.includes('order by n.created_at desc'));
  // The plain inbox must NOT filter on read state.
  assert.ok(!select.sql.includes('un.read_at is null'));
});

test('unreadOnly adds the read_at IS NULL filter', async () => {
  const db = makeDb([['join notifications', () => [JOINED_ROWS, []]]]);
  await getNotifications({ userId: 12, unreadOnly: true, db });
  const select = db.queries[0];
  assert.ok(select.sql.includes('and un.read_at is null'));
  assert.deepEqual(select.values, [12, 50, 0]);
});

test('the archived inbox selects only archived rows ordered by archived_at', async () => {
  const db = makeDb([['join notifications', () => [JOINED_ROWS, []]]]);
  await getArchivedNotifications({ userId: 12, db });
  const select = db.queries[0];
  assert.ok(select.sql.includes('un.archived_at is not null'));
  assert.ok(select.sql.includes('order by un.archived_at desc'));
  assert.deepEqual(select.values, [12, 50, 0]);
});

test('counts are computed per user (unread = active+unread, archived = archived)', async () => {
  const db = makeDb([['coalesce(sum(un.archived_at is null), 0)', () => [[{ all_count: '12', unread: '3', archived: '9' }], []]]]);
  const counts = await getNotificationCounts(42, db);
  assert.deepEqual(counts, { all: 12, unread: 3, archived: 9 });
  const select = db.queries[0];
  assert.ok(select.sql.includes('from user_notifications un'));
  assert.ok(select.sql.includes('where un.user_id = ?'));
});

test('state operations are always bound to (notification_id, user_id)', async () => {
  const cases = [
    [markAsRead, 'coalesce(read_at, now())'],
    [markAsUnread, 'set read_at = null'],
    [archiveNotification, 'set archived_at = now()'],
    [restoreNotification, 'set archived_at = null'],
  ];
  for (const [fn, fragment] of cases) {
    const db = makeDb([['update user_notifications', () => [{ affectedRows: 1 }, []]]]);
    await fn(7, 42, db);
    const update = db.queries[0];
    assert.ok(update.sql.includes('where notification_id = ? and user_id = ?'), fragment);
    assert.ok(update.sql.includes(fragment), fragment);
    assert.deepEqual(update.values, [7, 42]);
  }
});

test('ensureUserNotification distinguishes a missing/foreign row from a no-op transition', async () => {
  const yes = makeDb([['select 1 from user_notifications', () => [[{ 1: 1 }], []]]]);
  assert.deepEqual(await ensureUserNotification(7, 42, yes), true);
  const no = makeDb([['select 1 from user_notifications', () => [[], []]]]);
  assert.deepEqual(await ensureUserNotification(7, 42, no), false);
});

test('mark-all-read touches only this user\'s active unread rows', async () => {
  const db = makeDb([['update user_notifications', () => [{ affectedRows: 5 }, []]]]);
  await markAllAsRead(42, db);
  const update = db.queries[0];
  assert.ok(update.sql.includes('where user_id = ? and archived_at is null and read_at is null'));
  assert.ok(update.sql.includes('set read_at = coalesce(read_at, now())'));
  assert.deepEqual(update.values, [42]);
});
