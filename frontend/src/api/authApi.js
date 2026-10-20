import { setActor } from "./historyApi";

// ponytail: auth pipeline disconnected — this module returns hardcoded data
// without touching the backend. Restore the cookie/session calls from git
// history when auth is re-enabled.

const HARDCODED_USER = {
  id: 1,
  email: "admin@hrsystem.local",
  name: "Admin User",
  picture: null,
  role: "admin",
  emailVerified: true,
};

export async function login({ email } = {}) {
  setActor(email || HARDCODED_USER.email);
  return HARDCODED_USER;
}

export async function logout() {
  setActor(null);
}

export async function getMe() {
  setActor(HARDCODED_USER.email);
  return HARDCODED_USER;
}

export async function registerAccount() {
  return { message: "Account created.", emailSent: false, user: HARDCODED_USER };
}

export async function resendVerification() {
  return { message: "Verification email sent.", emailSent: true };
}

export async function forgotPassword() {
  return { message: "Password reset instructions sent.", emailSent: true };
}

export async function resetPassword() {
  return { message: "Password updated. You can sign in with the new password now." };
}
