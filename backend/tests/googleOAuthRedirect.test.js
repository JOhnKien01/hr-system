// Unit tests for Google redirect URI handling from client PCs.
// Run with:  node --test tests/googleOAuthRedirect.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  getDerivedRedirectUris,
  getGoogleRedirectUri,
} = require('../utils/googleOAuth');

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

const CLEAN = {
  GOOGLE_REDIRECT_URIS: '',
  GOOGLE_REDIRECT_URI: undefined,
  PORT: '5000',
  BACKEND_PORT: undefined,
  APP_FRONTEND_PORT: undefined,
  APP_BASE_URL: '',
  APP_LAN_ADDRESS: '',
};

test('LAN interface addresses get redirect URIs on the server port', () => {
  withEnv(CLEAN, () => {
    const uris = getDerivedRedirectUris({
      'Wi-Fi': [{ family: 'IPv4', address: '192.168.137.85', internal: false }],
      Loopback: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
      LinkLocal: [{ family: 'IPv4', address: '169.254.10.2', internal: false }],
    });
    assert.ok(uris.includes('http://192.168.137.85:5000/api/auth/google/callback'));
    assert.ok(uris.includes('http://192.168.137.85:5000/api/backups/cloud/callback'));
    assert.ok(!uris.some((uri) => uri.includes('169.254.10.2')));
  });
});

test('a LAN redirect URI is swapped to the allowed loopback URI for Google', () => {
  withEnv({ ...CLEAN, GOOGLE_REDIRECT_URIS: 'http://localhost:5000/api/auth/google/callback' }, () => {
    assert.equal(
      getGoogleRedirectUri('http://192.168.137.1:5000/api/auth/google/callback'),
      'http://localhost:5000/api/auth/google/callback'
    );
    assert.equal(
      getGoogleRedirectUri('http://localhost:5173/api/auth/google/callback'),
      'http://localhost:5173/api/auth/google/callback'
    );
    assert.equal(
      getGoogleRedirectUri('https://hris.example.gov/api/auth/google/callback'),
      'https://hris.example.gov/api/auth/google/callback'
    );
  });
});

test('a LAN address without an allowed loopback URI is left unchanged', () => {
  withEnv({ ...CLEAN, GOOGLE_REDIRECT_URIS: '', PORT: '6000' }, () => {
    assert.equal(
      getGoogleRedirectUri('http://192.168.137.1:5000/api/auth/google/callback'),
      'http://192.168.137.1:5000/api/auth/google/callback'
    );
  });
});
