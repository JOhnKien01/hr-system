const assert = require('node:assert/strict');
const test = require('node:test');
const { parsePagination } = require('../utils/pagination');

test('default null params uses defaults', async () => {
  const p = parsePagination({});
  assert.equal(p.limit, 100);
  assert.equal(p.offset, 0);
});

test('limit at minimum boundaries', async () => {
  const p = parsePagination({ limit: 1, offset: 0 });
  assert.equal(p.limit, 1);
  assert.equal(p.offset, 0);
});

test('limit at maximum boundaries', async () => {
  const p = parsePagination({ limit: 200, offset: 0 });
  assert.equal(p.limit, 200);
  assert.equal(p.offset, 0);
});

test('limit beyond max is clamped', async () => {
  const p = parsePagination({ limit: 9999, offset: 0 });
  assert.equal(p.limit, 200);
  assert.equal(p.offset, 0);
});

test('offset negative becomes 0', async () => {
  const p = parsePagination({ limit: 50, offset: -5 });
  assert.equal(p.limit, 50);
  assert.equal(p.offset, 0);
});

test('fractional limit uses floor to default', async () => {
  const p = parsePagination({ limit: 50.5, offset: 10 });
  assert.equal(p.limit, 100);
  assert.equal(p.offset, 10);
});

test('fractional offset uses floor to fallback to 0', async () => {
  const p = parsePagination({ limit: 50, offset: 10.9 });
  assert.equal(p.limit, 50);
  assert.equal(p.offset, 0);
});

test('non-numeric values fall back', async () => {
  const p = parsePagination({ limit: 'abc', offset: 'xyz' });
  assert.equal(p.limit, 100);
  assert.equal(p.offset, 0);
});

test('partial valid params are preserved', async () => {
  const p = parsePagination({ limit: 75, offset: 'invalid' });
  assert.equal(p.limit, 75);
  assert.equal(p.offset, 0);
});

test('valid pagination passes through', async () => {
  const p = parsePagination({ limit: 75, offset: 100 });
  assert.equal(p.limit, 75);
  assert.equal(p.offset, 100);
});