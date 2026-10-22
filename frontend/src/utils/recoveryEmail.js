// The recovery address is the one the visitor typed on the sign-in page, so
// the sign-in page has to reject an empty or malformed address before it
// hands anything over. These are the rules the page enforces, kept pure so
// they can be tested directly.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRecoveryEmail(value) {
  const email = String(value || "").trim();
  if (!email) {
    return {
      ok: false,
      message: "Enter your email address above first, then choose Forgot Password?.",
    };
  }
  if (!EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      message:
        "That email address doesn't look right. Correct it above, then choose Forgot Password?.",
    };
  }
  return { ok: true, email: email.toLowerCase() };
}
