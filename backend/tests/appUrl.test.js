// Unit tests for the frontend-origin resolver used to build password-reset
// links. Run with:  node --test tests/appUrl.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  baseUrl,
  allowedOrigins,
  resolveFrontendOrigin,
  buildResetUrl,
  buildFrontendUrl,
  frontendPort,
  resetPath,
  lanHost,
  refreshLanAddress,
} = require('../utils/appUrl');
const { detectLanAddress, detectPrimaryAddress, listLanAddresses } = require('../utils/lanAddress');

function withEnv(values, fn) {
  const before = { ...process.env };
  for (const key of Object.keys(values)) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    return fn();
  } finally {
    process.env = before;
  }
}

// Nothing configured: the address is detected from the machine's interfaces.
const DETECTED = { APP_BASE_URL: undefined, APP_LAN_ADDRESS: undefined, APP_ALLOWED_ORIGINS: undefined };

test('without configuration the LAN address is detected', () => {
  withEnv(DETECTED, () => {
    const detected = detectLanAddress();
    if (!detected) {
      // A machine with no LAN (CI): there is simply no address.
      assert.equal(baseUrl(), '');
      return;
    }
    assert.equal(baseUrl(), `http://${detected}:${frontendPort()}`);
    assert.equal(lanHost(), detected);
  });
});

test('an explicit APP_BASE_URL wins over the detection', () => {
  withEnv({ ...DETECTED, APP_BASE_URL: 'https://hris.example.gov' }, () => {
    assert.equal(baseUrl(), 'https://hris.example.gov');
  });
});

test('APP_LAN_ADDRESS pins the host while the port stays configurable', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85', APP_FRONTEND_PORT: '8080' }, () => {
    assert.equal(baseUrl(), 'http://192.168.137.85:8080');
  });
});

test('the frontend port is configurable and defaults to 5173', () => {
  withEnv({ ...DETECTED, APP_FRONTEND_PORT: undefined }, () => {
    assert.equal(frontendPort(), '5173');
  });
  withEnv({ ...DETECTED, APP_FRONTEND_PORT: '3000' }, () => {
    assert.equal(frontendPort(), '3000');
  });
  withEnv({ ...DETECTED, APP_FRONTEND_PORT: 'not-a-port' }, () => {
    assert.equal(frontendPort(), '5173');
  });
});

test('the reset route is configurable', () => {
  withEnv({ ...DETECTED, APP_RESET_PATH: undefined }, () => {
    assert.equal(resetPath(), '/reset-password');
  });
  withEnv({ ...DETECTED, APP_RESET_PATH: '/account/recover' }, () => {
    assert.equal(resetPath(), '/account/recover');
    assert.ok(buildResetUrl('tok', '').endsWith('/account/recover?token=tok'));
  });
});

test('a configured host may be a hostname', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: 'hris-office.local' }, () => {
    assert.equal(baseUrl(), 'http://hris-office.local:5173');
  });
});

test('a trusted client origin is honoured (the device may be on another adapter)', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85', APP_ALLOWED_ORIGINS: 'http://192.168.0.9:5173' }, () => {
    assert.equal(resolveFrontendOrigin('http://192.168.0.9:5173'), 'http://192.168.0.9:5173');
  });
});

test('an untrusted client origin is ignored - it can never redirect a reset link', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(resolveFrontendOrigin('http://evil.example.com'), 'http://192.168.137.85:5173');
    assert.equal(resolveFrontendOrigin('http://192.168.137.85.evil.com'), 'http://192.168.137.85:5173');
  });
});

test('loopback is not trusted - a localhost link would not open on another device', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.notEqual(resolveFrontendOrigin('http://localhost:5173'), 'http://localhost:5173');
    assert.equal(resolveFrontendOrigin('http://localhost:5173'), 'http://192.168.137.85:5173');
  });
});

test('no client origin falls back to the configured base URL', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(resolveFrontendOrigin(''), 'http://192.168.137.85:5173');
    assert.equal(resolveFrontendOrigin(undefined), 'http://192.168.137.85:5173');
  });
});

test('only http and https origins are accepted', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(resolveFrontendOrigin('javascript:alert(1)'), 'http://192.168.137.85:5173');
    assert.equal(resolveFrontendOrigin('file:///etc/passwd'), 'http://192.168.137.85:5173');
  });
});

test('the reset link points at the frontend route, never the API origin', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    const url = buildResetUrl('tok123', '');
    assert.equal(url, 'http://192.168.137.85:5173/reset-password?token=tok123');
  });
});

test('the token is url-encoded in the link', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(buildResetUrl('a b&c', ''), 'http://192.168.137.85:5173/reset-password?token=a%20b%26c');
  });
});

test('no token means no link', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(buildResetUrl('', ''), '');
  });
});

test('the allow-list contains the base origin and the detected LAN origins', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    const list = allowedOrigins();
    assert.ok(list.includes('http://192.168.137.85:5173'));
  });
});

test('without configuration there is no link at all (never a guessed address)', () => {
  withEnv({ ...DETECTED, APP_BASE_URL: '', APP_LAN_ADDRESS: '' }, () => {
    if (detectLanAddress()) {
      // The machine has a LAN, so a detected address is used - never a guess.
      assert.ok(baseUrl().startsWith('http://'));
    } else {
      assert.equal(baseUrl(), '');
      assert.equal(resolveFrontendOrigin('http://localhost:5173'), '');
      assert.equal(buildResetUrl('tok', 'http://localhost:5173'), '');
    }
  });
});

test('a base path (reverse proxy) is preserved', () => {
  withEnv({ ...DETECTED, APP_BASE_URL: 'https://hris.example.gov/hris/' }, () => {
    assert.equal(baseUrl(), 'https://hris.example.gov/hris');
    assert.equal(buildResetUrl('tok', ''), 'https://hris.example.gov/hris/reset-password?token=tok');
  });
});

test('the frontend path is built with a leading slash', () => {
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: '192.168.137.85' }, () => {
    assert.equal(buildFrontendUrl('reset-password', ''), 'http://192.168.137.85:5173/reset-password');
  });
});

test('the address the OS routes through wins over the other adapters', async () => {
  const primary = await detectPrimaryAddress();
  if (!primary) return; // no default route on this machine - nothing to assert
  const known = listLanAddresses().map((c) => c.address);
  if (!known.includes(primary)) return; // the routed interface is filtered out

  await refreshLanAddress();
  withEnv({ ...DETECTED, APP_LAN_ADDRESS: undefined }, () => {
    assert.equal(lanHost(), primary);
  });
});

test('the routed address is never a loopback or link-local address', async () => {
  const primary = await detectPrimaryAddress();
  if (!primary) return;
  assert.ok(!/^127\./.test(primary));
  assert.ok(!/^169\.254\./.test(primary));
});
