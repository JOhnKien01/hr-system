const nodemailer = require('nodemailer');
const { createLogger } = require('../utils/logger');

const log = createLogger('email');

// Gmail SMTP via an app password. All values come from backend/.env.local:
//   EMAIL_USER          — full Gmail address used as sender (e.g. hrmsofficial@gmail.com)
//   EMAIL_APP_PASSWORD  — Gmail App Password (16 chars, no spaces) from Google
//                         Account → Security → 2-Step Verification → App passwords
//   APP_BASE_URL        — frontend origin for links inside the emails
// Never hardcode these, never log them (the logger redacts keys anyway).
//
// When not configured, every send resolves to { sent: false, reason: 'not_configured' }
// instead of throwing, so registration/reset flows degrade to an explicit retry
// path rather than silently claiming success.

const APP_BASE_URL = (process.env.APP_BASE_URL || '').replace(/\/$/, '');

let transporter = null;

function isConfigured() {
  return Boolean(process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD);
}

function getTransport() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'smtp.gmail.com',
      port: Number(process.env.EMAIL_PORT || 465),
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD,
      },
    });
  }
  return transporter;
}

// send 
async function sendMail({ to, subject, text }) {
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
    });
    log.info('email_sent', { to });
    return { sent: true };
  } catch (err) {
    log.error('email_send_failed', { to, error: err.message });
    return { sent: false, reason: 'send_failed' };
  }
}

function sendVerificationEmail({ to, token }) {
  const link = `${APP_BASE_URL}/verify?token=${token}`;
  return sendMail({
    to,
    subject: 'Verify your DOTr HRIS account',
    text: [
      'Welcome to the DOTr Human Resource Information System.',
      '',
      'Confirm your email address to activate your account:',
      link,
      '',
      'This link is single-use and expires in 24 hours.',
    ].join('\n'),
  });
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
      'If you did not request this, ignore this email — your password stays unchanged.',
    ].join('\n'),
  });
}

module.exports = { sendVerificationEmail, sendResetEmail, isConfigured };
