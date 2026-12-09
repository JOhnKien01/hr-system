const { createLogger } = require('../utils/logger');

const log = createLogger('auth');

// Safe summary of the login/register payload — lists which fields were
// supplied WITHOUT echoing any values (credentials are never logged).
function safeBodySummary(body) {
  const keys = Object.keys(body || {});
  const sensitive = ['password', 'pass', 'token'];
  return {
    fields: keys,
    hasCredentials: keys.some((key) => sensitive.includes(String(key).toLowerCase())),
  };
}

exports.handleRegister = (req, res) => {
  log.info('register_attempt', { summary: safeBodySummary(req.body) });
  // Placeholder only — never echo the submitted payload back (it may hold
  // credentials). Wire this up to real registration/password-hashing.
  res.json({ message: 'Register endpoint hit' });
};

exports.handleLogin = (req, res) => {
  log.info('login_attempt', { summary: safeBodySummary(req.body) });
  // Placeholder only — never echo the submitted payload back (it may hold
  // credentials). Wire this up to real login/session issuance.
  res.json({ message: 'Login endpoint hit' });
};