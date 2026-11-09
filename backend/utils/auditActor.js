// Who performed an action, as recorded in audit_log / system_log.
//
// The ONLY trustworthy source is the signed-in session. The frontend sends an
// X-Actor header (and the desktop shell used to), but headers are client
// controlled: trusting them lets any caller attribute their changes to another
// employee. Routes using this helper are session-guarded, so req.user is
// always present in practice; the 'System' fallback covers server-side jobs and
// defensive calls.
//
// Covered by tests/auditActor.test.js.

function resolveAuditActor(user) {
  if (!user) return 'System';
  const name =
    user.name ||
    [user.first_name, user.last_name].filter(Boolean).join(' ') ||
    user.email ||
    'System';
  return String(name).slice(0, 150);
}

module.exports = { resolveAuditActor };
