const nodemailer = require('nodemailer');
const { createLogger } = require('../utils/logger');
const { buildResetUrl, refreshLanAddress } = require('./appUrl');

const log = createLogger('email');

let transporter = null;

function isConfigured() {
  return Boolean(process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD);
}

function getTransport() {
  if (!transporter) {
    const port = Number(process.env.EMAIL_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'smtp.gmail.com',
      port,
      // Port 465 is implicit TLS; any other port (587, 2525, a local test
      // sink) negotiates STARTTLS or plain. Hardcoding secure:true would make
      // every non-465 port fail to connect.
      secure: port === 465,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD,
      },
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  if (!isConfigured()) {
    log.warn('email_not_configured', { to });
    return { sent: false, reason: 'not_configured' };
  }
  try {
    await getTransport().sendMail({
      from: `"DOTr HRIS" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });
    log.info('email_sent', { to });
    return { sent: true };
  } catch (err) {
    const msg = String(err && err.message || ''); const authFailure = /535|BadCredentials|Invalid login|Username and Password not accepted|EAUTH/i.test(msg); log.error('email_send_failed', { to, error: msg, authFailure });
    return { sent: false, reason: authFailure ? 'auth_failed' : 'send_failed' };
  }
}

function sendVerificationPin({ to, code, expiresInMinutes = 10 }) {
  const subject = 'Your DOTr HRIS verification code';
  const text = [
    'Welcome to the DOTr Human Resource Information System.',
    '',
    'Your 6-digit verification code is:',
    '',
    code,
    '',
    `This code expires in ${expiresInMinutes} minutes.`,
    'Enter it in the application to confirm your email address.',
    '',
    'If you did not create an account, you can ignore this email.',
  ].join('\n');
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
      <h2 style="color:#1a3a6b;">Verify your DOTr HRIS account</h2>
      <p>Welcome to the DOTr Human Resource Information System.</p>
      <p>Your 6-digit verification code is:</p>
      <div style="font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center;padding:16px;background:#f4f6fa;border-radius:8px;margin:16px 0;">${code}</div>
      <p>This code expires in ${expiresInMinutes} minutes. Enter it in the application to confirm your email address.</p>
      <p style="color:#666;font-size:12px;">If you did not create an account, you can ignore this email.</p>
    </div>
  `;
  return sendMail({ to, subject, text, html });
}

// The reset link points at the FRONTEND (not the API origin) and its host
// comes from the deployment configuration - see utils/appUrl.js. The caller
// may pass the origin the request came from; it is only used when it is on
// the configured allow-list, so a reset link can never be pointed at an
// address the deployment does not serve.
function sendResetEmail({ to, token, appOrigin }) {
  // Re-detect the LAN address first: if the app was moved to another
  // network, the link must follow it.
  return refreshLanAddress().then(() => {
    const link = buildResetUrl(token, appOrigin);
    if (!link) {
      throw new Error('Unable to build a password-reset link: no trusted frontend origin is configured (set APP_BASE_URL or APP_LAN_ADDRESS).');
    }
    return sendMail({
      to,
      subject: 'Reset your DOTr HRIS password',
      text: [
        'A password reset was requested for your DOTr HRIS account.',
        '',
        'Create a new password here:',
        link,
        '',
        'This link is single-use and expires in 1 hour.',
        'If you did not request this, ignore this email — your password stays unchanged.',
      ].join('\n'),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
          <h2 style="color:#1a3a6b;">Reset your DOTr HRIS password</h2>
          <p>A password reset was requested for your DOTr HRIS account.</p>
          <p><a href="${link}" style="color:#2563eb;">Create a new password</a></p>
          <p style="font-size:12px;color:#666;">This link is single-use and expires in 1 hour. If you did not request this, ignore this email — your password stays unchanged.</p>
        </div>
      `,
    });
  });
}

// Verification link for a requested login-email change. The link points at the
// API (not the SPA): opening it confirms the token and applies the change.
function sendEmailChangeVerification({ to, link, expiresInMinutes = 60 }) {
  return sendMail({
    to,
    subject: 'Confirm your new DOTr HRIS login email',
    text: [
      'A login email change was requested for your DOTr HRIS account.',
      '',
      'Confirm the new address here:',
      link,
      '',
      `This link is single-use and expires in ${expiresInMinutes} minutes.`,
      'If you did not request this, ignore this email — your login email stays unchanged.',
    ].join('\n'),
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
        <h2 style="color:#1a3a6b;">Confirm your new login email</h2>
        <p>A login email change was requested for your DOTr HRIS account.</p>
        <p><a href="${link}" style="color:#2563eb;">Confirm the new address</a></p>
        <p style="font-size:12px;color:#666;">This link is single-use and expires in ${expiresInMinutes} minutes. If you did not request this, ignore this email — your login email stays unchanged.</p>
      </div>
    `,
  });
}

// Second-factor code for an account password change. Same shape as the
// registration PIN but with wording that makes the purpose unambiguous.
function sendPasswordChangeOtp({ to, code, expiresInMinutes = 5 }) {
  const text = [
    'A password change was requested for your DOTr HRIS account.',
    '',
    'Your 6-digit verification code is:',
    '',
    code,
    '',
    `This code expires in ${expiresInMinutes} minutes and can be used once.`,
    'If you did not request this, ignore this email — your password stays unchanged.',
  ].join('\n');
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
      <h2 style="color:#1a3a6b;">Confirm your DOTr HRIS password change</h2>
      <p>A password change was requested for your DOTr HRIS account.</p>
      <p>Your 6-digit verification code is:</p>
      <div style="font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center;padding:16px;background:#f4f6fa;border-radius:8px;margin:16px 0;">${code}</div>
      <p>This code expires in ${expiresInMinutes} minutes and can be used once.</p>
      <p style="color:#666;font-size:12px;">If you did not request this, ignore this email — your password stays unchanged.</p>
    </div>
  `;
  return sendMail({
    to,
    subject: 'Confirm your DOTr HRIS password change',
    text,
    html,
  });
}

<<<<<<< HEAD
module.exports = { sendVerificationPin, sendPasswordChangeOtp, sendResetEmail, sendEmailChangeVerification, isConfigured };
=======
module.exports = { sendMail, sendVerificationPin, sendPasswordChangeOtp, sendResetEmail, sendEmailChangeVerification, isConfigured };
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

