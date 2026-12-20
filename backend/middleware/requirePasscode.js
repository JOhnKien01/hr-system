// Guard for irreversible endpoints (permanent delete, empting the Trash Bin).
//
// The request must carry the signed-in user's Security Passcode in
// `req.body.passcode`. It is compared against the stored bcrypt hash on
// the server — the frontend's confirmation dialog is convenience, never proof.
//
// Mount AFTER `requireSession` (it needs req.user) and AFTER the JSON body
// parser, and pair it with a per-user rate limiter so the endpoint cannot be
// used as a passcode oracle.

const { verifySessionPasscode } = require('../utils/passcodeGuard');
const { resolveAuditActor } = require('../utils/auditActor');

async function requirePasscodeForDestructiveAction(req, res, next) {
  try {
    const actor = resolveAuditActor(req.user);
    // Raw-body routes (backup import) cannot carry a JSON body, so they send the
    // passcode in `X-Security-Passcode` instead.
    const passcode = req.body?.passcode ?? req.headers['x-security-passcode'];
    const result = await verifySessionPasscode(req.user?.id, passcode, undefined, actor);
    if (result.ok) return next();

    const body = { error: result.error };
    for (const key of [
      'lockedUntil',
      'remainingSeconds',
      'failedAttempts',
      'remainingAttempts',
      'lockLevel',
      'lockoutDurationSeconds',
    ]) {
      if (result[key] !== undefined) body[key] = result[key];
    }
    return res.status(result.status).json(body);
  } catch (err) {
    return next(err);
  }
}

module.exports = { requirePasscodeForDestructiveAction };
