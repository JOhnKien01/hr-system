// Sends one test verification code so the mail path can be checked without
// registering an account.
//
//   node scripts/sendTestEmail.js someone@gmail.com
//
// Prints exactly why a send failed (credentials vs. network) and never logs
// the code itself.
const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local') });
const { sendVerificationPin, isConfigured } = require('../utils/mailer');

const to = process.argv[2] || process.env.EMAIL_USER;

(async () => {
  if (!to) {
    console.error('Usage: node scripts/sendTestEmail.js <recipient@example.com>');
    process.exit(1);
  }
  if (!isConfigured()) {
    console.error('EMAIL_USER / EMAIL_APP_PASSWORD are not set in .env.local');
    process.exit(1);
  }

  const code = String(require('node:crypto').randomInt(0, 1000000)).padStart(6, '0');
  const result = await sendVerificationPin({ to, code, expiresInMinutes: 10 });

  if (result.sent) {
    console.log(`OK — a test verification code was accepted for delivery to ${to}.`);
    console.log('(The code is not printed. Check the inbox.)');
  } else if (result.reason === 'auth_failed') {
    console.error('FAILED — Gmail rejected the credentials (535 BadCredentials).');
    console.error('Fix EMAIL_USER / EMAIL_APP_PASSWORD in backend/.env.local:');
    console.error('  - the App Password must be 16 characters (no spaces)');
    console.error('  - it must belong to the same account as EMAIL_USER');
    console.error('  - 2-Step Verification must be ON for that account');
  } else {
    console.error(`FAILED (${result.reason}) — see the backend log for the SMTP response.`);
  }
  process.exit(result.sent ? 0 : 1);
})();
