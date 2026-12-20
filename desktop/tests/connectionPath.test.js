const test = require('node:test');
const assert = require('node:assert/strict');

const { classifyServerPath } = require('../connectionPath');

const lan = [{ name: 'Wi-Fi', address: '192.168.1.5', netmask: '255.255.255.0' }];

test('a Tailscale address is classified as Tailscale', () => {
  assert.equal(classifyServerPath('100.101.102.103', lan, '192.168.1.1').kind, 'tailscale');
  assert.equal(classifyServerPath('hris-server.tail1234.ts.net', lan, '').kind, 'tailscale');
});

test('a server on the same subnet with a different gateway is the LAN', () => {
  const path = classifyServerPath('192.168.1.10', lan, '192.168.1.1');
  assert.equal(path.kind, 'lan');
  assert.match(path.detail, /Wi-Fi/);
});

test('a server that is this PC\'s gateway is the server hotspot', () => {
  assert.equal(classifyServerPath('192.168.137.1', [{ name: 'Local Area Connection* 12', address: '192.168.137.42', netmask: '255.255.255.0' }], '192.168.137.1').kind, 'hotspot');
});

test('a server outside every local subnet is another route', () => {
  assert.equal(classifyServerPath('10.0.0.5', lan, '192.168.1.1').kind, 'other');
});

test('an unparsable address does not crash', () => {
  assert.equal(classifyServerPath('not-an-ip', lan, '').kind, 'other');
  assert.equal(classifyServerPath('', lan, '').kind, 'other');
});
