// Unit tests for the LAN address detection.
//   node --test tests/lanAddress.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  listLanAddresses,
  detectLanAddress,
  detectPrimaryAddress,
  isPrivateIPv4,
  isPublicIPv4,
} = require('../utils/lanAddress');

// A machine like the office desktop: Wi-Fi on the office LAN, a second
// Ethernet adapter, a virtual VMware adapter, a WSL adapter and loopback.
const INTERFACES = {
  'Loopback Pseudo-Interface 1': [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
  'Wi-Fi': [{ family: 'IPv4', address: '192.168.137.85', internal: false }],
  'Ethernet': [{ family: 'IPv4', address: '10.0.0.20', internal: false }],
  'VMware Network Adapter VMnet8': [{ family: 'IPv4', address: '192.168.99.1', internal: false }],
  'vEthernet (WSL)': [{ family: 'IPv4', address: '172.24.5.1', internal: false }],
  'Bluetooth Network Connection': [{ family: 'IPv4', address: '169.254.10.20', internal: false }],
  'Wi-Fi (IPv6)': [{ family: 'IPv6', address: 'fe80::1', internal: false }],
};

test('loopback and link-local addresses are never candidates', () => {
  const addresses = listLanAddresses(INTERFACES).map((c) => c.address);
  assert.ok(!addresses.includes('127.0.0.1'));
  assert.ok(!addresses.includes('169.254.10.20'));
});

test('IPv6 interfaces are ignored', () => {
  const addresses = listLanAddresses(INTERFACES).map((c) => c.address);
  assert.ok(!addresses.some((a) => a.includes(':')));
});

test('the real LAN adapter outranks the virtual ones', () => {
  const best = listLanAddresses(INTERFACES)[0];
  assert.equal(best.address, '192.168.137.85');
  assert.equal(best.name, 'Wi-Fi');
});

test('virtual adapters are ranked below the physical ones', () => {
  const addresses = listLanAddresses(INTERFACES).map((c) => c.address);
  const wiFi = addresses.indexOf('192.168.137.85');
  const vmware = addresses.indexOf('192.168.99.1');
  const wsl = addresses.indexOf('172.24.5.1');
  assert.ok(wiFi < vmware);
  assert.ok(wiFi < wsl);
});

test('a private address outranks a public one', () => {
  const mixed = {
    'Wi-Fi': [{ family: 'IPv4', address: '203.0.113.7', internal: false }],
    Ethernet: [{ family: 'IPv4', address: '192.168.1.20', internal: false }],
  };
  assert.equal(detectLanAddress(mixed), '192.168.1.20');
});

test('several physical adapters are both offered, best first', () => {
  const candidates = listLanAddresses(INTERFACES);
  assert.ok(candidates.length >= 3);
  assert.equal(candidates[0].address, '192.168.137.85');
  assert.ok(candidates.some((c) => c.address === '10.0.0.20'));
});

test('a machine with no usable interface yields no address', () => {
  assert.equal(detectLanAddress({}), '');
  assert.equal(detectLanAddress({ 'Loopback Pseudo-Interface 1': [{ family: 'IPv4', address: '127.0.0.1', internal: true }] }), '');
});

test('private ranges are recognised', () => {
  assert.equal(isPrivateIPv4('10.1.2.3'), true);
  assert.equal(isPrivateIPv4('172.16.0.1'), true);
  assert.equal(isPrivateIPv4('172.31.255.1'), true);
  assert.equal(isPrivateIPv4('192.168.1.1'), true);
  assert.equal(isPrivateIPv4('172.32.0.1'), false);
  assert.equal(isPrivateIPv4('8.8.8.8'), false);
});

test('public addresses are recognised', () => {
  assert.equal(isPublicIPv4('8.8.8.8'), true);
  assert.equal(isPublicIPv4('192.168.1.1'), false);
  assert.equal(isPublicIPv4('127.0.0.1'), false);
});

test('the routed address is a real, non-loopback address', async () => {
  const primary = await detectPrimaryAddress();
  if (!primary) return; // no default route here - nothing to assert
  assert.ok(!/^127\./.test(primary), 'must not be loopback');
  assert.ok(!/^169\.254\./.test(primary), 'must not be link-local');
  assert.match(primary, /^\d{1,3}(\.\d{1,3}){3}$/);
});
