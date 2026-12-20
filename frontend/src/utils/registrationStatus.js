// Turns a registration / verification API result into the status the UI
// shows. Pure and dependency-free so it can be unit tested.
//
// The important distinction: "the account was created" is NOT the same
// outcome as "the account can sign in". A registration that still needs a
// 6-digit PIN is PENDING, and the UI must say so in a neutral tone - never
// in the red error style reserved for real failures.

export const TONE = {
  pending: "pending",
  success: "success",
  warning: "warning",
  error: "error",
};

/**
 * @param {{ emailSent?: boolean, pending?: boolean, email?: string }} result
 *   result.emailSent  - the mail service accepted the message
 *   result.pending    - the account exists but is not verified yet
 *   result.email      - where the code was (or should be) sent
 */
export function registrationOutcome(result = {}) {
  const email = result.email || "";

  if (result.emailSent) {
    return {
      tone: TONE.pending,
      title: "Verify your email address",
      message:
        "We sent a 6-digit verification code to your email address. Enter the code to confirm your account and activate sign-in.",
      email,
      needsVerification: true,
    };
  }

  // The account exists, but the code never left. The user keeps the pending
  // account and can resend - no need to register again.
  return {
    tone: TONE.warning,
    title: "Verification code not sent",
    message:
      "Your account was created, but the verification code could not be emailed yet. Try resending the code to continue.",
    email,
    needsVerification: true,
  };
}

/** The account passed PIN verification - it waits for admin approval. */
export function verificationOutcome(email = "") {
  return {
    tone: TONE.pending,
    title: "Email verified",
    message: "Your email is verified. You can sign in once an administrator approves your account.",
    email,
    needsVerification: false,
  };
}

/** The code was mailed again. */
export function resendOutcome(email = "") {
  return {
    tone: TONE.success,
    title: "Verification code sent",
    message:
      "A new 6-digit verification code is on its way. It replaces the previous one and expires in 10 minutes.",
    email,
    needsVerification: true,
  };
}
