// The Google callback's stale-session recovery must be opt-in through the
// server-created OAuth state, never through the callback URL alone.
// Run with:  node tests/googleLoginTakeover.test.js
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'middleware', 'auth.js'),
  'utf8',
);

let failed = 0;
function check(cond, label) {
  console.log(`${cond ? 'ok' : 'FAIL'} - ${label}`);
  if (!cond) failed += 1;
}

// The start route records the flag in the OAuth state, and only for sign-in.
check(
  /const takeOver = String\(req\.query\.take_over \|\| ''\) === '1';/.test(source),
  'the start route reads take_over from its query',
);
check(
  /takeOver: mode === 'login' && takeOver,/.test(source),
  'the OAuth state carries the flag, and only in login mode',
);

// The callback refuses a live session by default and revokes only on the
// recorded flag; an abandoned session (no live socket) needs no flag.
check(
  /if \(!abandoned && !saved\?\.takeOver\) return redirectFail\('already_logged_in'\);/.test(source),
  'the callback still answers already_logged_in for a live session without the flag',
);
check(
  /if \(!abandoned && !saved\?\.takeOver\) return redirectFail\('already_logged_in'\);\s*\n\s*await destroyUserSessions\(user\.id\);\s*\n\s*await clearUserCurrentSession\(user\.id\);/m.test(source),
  'the flag revokes the tracked session before signing in',
);
check(
  /google_login_takeover/.test(source),
  'the takeover is logged',
);
check(
  /google_login_released_abandoned_session/.test(source),
  'the abandoned-session release is logged',
);

// The Google path already verified the address before reaching this branch.
const verification = source.indexOf("if (!profile.emailVerified) return redirectFail('email_unverified');");
const takeover = source.indexOf("if (!abandoned && !saved?.takeOver) return redirectFail('already_logged_in');");
check(
  verification !== -1 && takeover !== -1 && verification < takeover,
  'email verification happens before the takeover branch',
);

console.log(failed === 0 ? '\nall checks passed' : `\n${failed} check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
