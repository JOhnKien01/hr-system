// Guard for irreversible endpoints (permanent delete, empting the Trash Bin).
//
// The request must carry the signed-in user's Security Passcode in
// `req.body.passcode`. It is compared against the stored bcrypt hash on the
// server — the frontend's confirmation dialog is convenience, never proof.
//
// Mount AFTER `requireSession` (it needs req.user) and AFTER the JSON body
// parser, and pair it with a per-user rate limiter so the endpoint cannot be
// used as a passcode oracle.

const { verifySessionPasscode } = require('../utils/passcodeGuard');

async function requirePasscodeForDestructiveAction(req, res, next) {
  try {
    const result = await verifySessionPasscode(req.user?.id, req.body?.passcode);
    if (result.ok) return next();

    const body = { error: result.error };
    if (result.lockedUntil) {
      body.lockedUntil = result.lockedUntil;
      body.remainingSeconds = result.remainingSeconds;
    }
    return res.status(result.status).json(body);
  } catch (err) {
    return next(err);
  }
}

module.exports = { requirePasscodeForDestructiveAction };
