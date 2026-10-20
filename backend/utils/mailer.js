const nodemailer = require('nodemailer');
const { createLogger } = require('../utils/logger');

const log = createLogger('email');

const APP_BASE_URL = (process.env.APP_BASE_URL || '').replace(/\/$/, '');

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

function sendResetEmail({ to, token }) {
  const link = `${APP_BASE_URL}/reset-password?token=${token}`;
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
      'If you did not request this, ignore this email � your password stays unchanged.',
    ].join('\n'),
  });
}

module.exports = { sendVerificationPin, sendResetEmail, isConfigured };

