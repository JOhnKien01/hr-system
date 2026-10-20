const express = require('express');

const router = express.Router();

// ponytail: auth pipeline disconnected — everyone is the same hardcoded admin.
// Restore the real session flow from git history when auth is re-enabled.
const HARDCODED_USER = {
  id: 1,
  email: 'admin@hrsystem.local',
  name: 'Admin User',
  picture: null,
  role: 'admin',
  emailVerified: true,
};

router.post('/login', (req, res) => res.json({ message: 'Login successful.', user: HARDCODED_USER }));
router.post('/logout', (req, res) => res.json({ message: 'Signed out.' }));
router.get('/me', (req, res) => res.json(HARDCODED_USER));
router.post('/register', (req, res) => res.status(201).json({ message: 'Account created.', emailSent: false, user: HARDCODED_USER }));
router.post('/verify-email', (req, res) => res.json({ message: 'Email verified. You can sign in now.' }));
router.post('/resend-verification', (req, res) => res.json({ message: 'Verification email sent.', emailSent: true }));
router.post('/forgot-password', (req, res) => res.json({ message: 'Password reset instructions sent.', emailSent: true }));
router.post('/reset-password', (req, res) => res.json({ message: 'Password updated. You can sign in with the new password now.' }));
router.get('/google', (req, res) => res.redirect('/dashboard'));
router.get('/google/callback', (req, res) => res.redirect('/dashboard'));

module.exports = router;
