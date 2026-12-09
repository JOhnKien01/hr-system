import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  SECURITY_PASSCODE_MAX_ATTEMPTS,
  validateSecurityPasscode,
} from "../utils/securityPasscode";
import {
  changeSecurityPasscode,
  getSecurityPasscodeState,
  registerSecurityPasscode,
  resetSecurityPasscode,
  updateSecurityLockSettings,
  updateSecurityPasscodeType,
  verifySecurityPasscode,
} from "../api/securityPasscodeApi";

const SecurityPasscodeContext = createContext(null);

const DEFAULT_AUTO_LOCK_MINUTES = 5;

// The passcode hash and lock preferences live on the user's database row; the
// provider starts loading them as soon as the authenticated layout mounts.
// `locked` stays in memory: a refresh starts locked again, which is the point
// of the application lock.
export function SecurityPasscodeProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [hasPasscode, setHasPasscode] = useState(false);
  const [registrationPending, setRegistrationPending] = useState(false);
  const [locked, setLocked] = useState(true);
  // Server-side lockout expiration (ISO string) or null. Kept in memory only:
  // on mount it is reloaded from the server state, so a refresh keeps the
  // countdown honest without a frontend-only timer.
  const [lockoutUntil, setLockoutUntil] = useState(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState(SECURITY_PASSCODE_MAX_ATTEMPTS);
  const [lockLevel, setLockLevel] = useState(0);
  const [lockoutDurationSeconds, setLockoutDurationSeconds] = useState(0);
  const [automaticLockEnabled, setAutomaticLockEnabled] = useState(true);
  const [automaticLockMinutes, setAutomaticLockMinutesState] = useState(DEFAULT_AUTO_LOCK_MINUTES);
  const [passcodeType, setPasscodeType] = useState("alphanumeric");
  const lockRef = useRef(null);

  // Server-provided attempt state. Undefined fields are left alone so a dialog
  // result does not blank values loaded by the status endpoint.
  const applyAttemptState = useCallback((state) => {
    if (!state) return;
    if (Number.isFinite(Number(state.failedAttempts))) {
      setFailedAttempts(Number(state.failedAttempts));
    }
    if (Number.isFinite(Number(state.remainingAttempts))) {
      setRemainingAttempts(Number(state.remainingAttempts));
    }
    if (Number.isFinite(Number(state.lockLevel))) {
      setLockLevel(Number(state.lockLevel));
    }
    if (Number.isFinite(Number(state.lockoutDurationSeconds))) {
      setLockoutDurationSeconds(Number(state.lockoutDurationSeconds));
    }
  }, []);

  const applyLoadedState = useCallback((state) => {
    setHasPasscode(Boolean(state?.hasPasscode));
    setPasscodeType(state?.passcodeType || "alphanumeric");
    setAutomaticLockEnabled(state?.automaticLockEnabled !== false);
    setAutomaticLockMinutesState(
      Number.isFinite(Number(state?.automaticLockMinutes)) && Number(state.automaticLockMinutes) > 0
        ? Number(state.automaticLockMinutes)
        : DEFAULT_AUTO_LOCK_MINUTES,
    );
    const until = state?.lockedUntil ? new Date(state.lockedUntil) : null;
    setLockoutUntil(until && until.getTime() > Date.now() ? until.toISOString() : null);
    setFailedAttempts(Number(state?.failedAttempts) || 0);
    setRemainingAttempts(
      Number.isFinite(Number(state?.remainingAttempts))
        ? Number(state.remainingAttempts)
        : SECURITY_PASSCODE_MAX_ATTEMPTS
    );
    setLockLevel(Number(state?.lockLevel) || 0);
    setLockoutDurationSeconds(Number(state?.lockoutDurationSeconds) || 0);
    setRegistrationPending(false);
    setLocked(true);
    setLoadError("");
    setLoading(false);
  }, []);

  // Initial load. State is only written after the request resolves, so the
  // effect itself does not trigger a synchronous render cascade.
  useEffect(() => {
    let cancelled = false;

    getSecurityPasscodeState()
      .then((state) => {
        if (!cancelled) applyLoadedState(state);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err?.message || "Could not load the Security Passcode settings.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyLoadedState]);

  const refreshState = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const state = await getSecurityPasscodeState();
      applyLoadedState(state);
    } catch (err) {
      setLoadError(err?.message || "Could not load the Security Passcode settings.");
      setLoading(false);
    }
  }, [applyLoadedState]);

  const registerPasscode = useCallback(async (value, type = passcodeType) => {
    const error = validateSecurityPasscode(value, type);
    if (error) return { ok: false, message: error };

    try {
      await registerSecurityPasscode(value, type);
      setHasPasscode(true);
      setPasscodeType(type);
      // Keep the setup screen's success confirmation visible until the user
      // acknowledges it; only then does the gate open.
      setRegistrationPending(true);
      setLocked(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err?.message || "Could not register the Security Passcode." };
    }
  }, []);

  const completeRegistration = useCallback(() => {
    setRegistrationPending(false);
    setLocked(false);
  }, []);

  const verifyingRef = useRef(false);

  const unlock = useCallback(async (value) => {
    // One verification at a time — a second caller gets an immediate,
    // non-counted answer instead of a second server request.
    if (verifyingRef.current) {
      return { ok: false, message: "Verification already in progress. Please wait." };
    }
    verifyingRef.current = true;
    try {
      const result = await verifySecurityPasscode(value);
      if (!result.rateLimited) applyAttemptState(result);
      if (!result.ok) {
        if (result.locked) setLockoutUntil(result.lockedUntil || null);
        return result;
      }
      setFailedAttempts(0);
      setRemainingAttempts(SECURITY_PASSCODE_MAX_ATTEMPTS);
      setLockLevel(0);
      setLockoutDurationSeconds(0);
      setLocked(false);
      return result;
    } catch (err) {
      return { ok: false, message: err?.message || "Could not verify the Security Passcode." };
    } finally {
      verifyingRef.current = false;
    }
  }, [applyAttemptState]);

  // Re-checks the server lockout (e.g. when the local countdown hits zero)
  // instead of trusting the frontend timer alone. Returns true if the
  // account is still locked, now with the server's own expiration.
  const refreshLockout = useCallback(async () => {
    try {
      const state = await getSecurityPasscodeState();
      applyAttemptState(state);
      const until = state?.lockedUntil ? new Date(state.lockedUntil) : null;
      const stillLocked = Boolean(until && until.getTime() > Date.now());
      setLockoutUntil(stillLocked ? until.toISOString() : null);
      return stillLocked;
    } catch {
      return false;
    }
  }, [applyAttemptState]);

  // Verification for confirmation dialogs (permanent delete, cleanup). The
  // whole result is returned — not just a boolean — so a dialog can show the
  // remaining lockout instead of misreporting a locked account as "incorrect".
  // A server/network problem throws so the dialog can show the actual reason.
  const verifyPasscode = useCallback(async (value) => {
    const result = await verifySecurityPasscode(value);
    if (!result.rateLimited) applyAttemptState(result);
    if (result.locked) setLockoutUntil(result.lockedUntil || null);
    return {
      ok: Boolean(result.ok),
      locked: Boolean(result.locked),
      lockedUntil: result.lockedUntil || null,
      rateLimited: Boolean(result.rateLimited),
    };
  }, [applyAttemptState]);

  const savePasscodeType = useCallback(async (type) => {
    const t = type === "pin" ? "pin" : "alphanumeric";
    try {
      await updateSecurityPasscodeType(t);
      setPasscodeType(t);
      setHasPasscode(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  const setPasscodeTypeLocal = useCallback((type) => {
    setPasscodeType(type === "pin" ? "pin" : "alphanumeric");
  }, []);

  const lock = useCallback(() => setLocked(true), []);

  const saveAutomaticLockSettings = useCallback(async ({ enabled, minutes } = {}) => {
    const parsed = Number(minutes);
    if (!Number.isFinite(parsed)) return false;

    const clamped = Math.min(120, Math.max(1, Math.round(parsed)));
    try {
      const saved = await updateSecurityLockSettings({
        automaticLockEnabled: Boolean(enabled),
        automaticLockMinutes: clamped,
      });
      setAutomaticLockEnabled(Boolean(saved?.automaticLockEnabled));
      setAutomaticLockMinutesState(
        Number.isFinite(Number(saved?.automaticLockMinutes))
          ? Number(saved.automaticLockMinutes)
          : clamped,
      );
      return true;
    } catch {
      return false;
    }
  }, []);

  const changePasscode = useCallback(async (currentPasscode, newPasscode, type) => {
    const t = type || passcodeType;
    const error = validateSecurityPasscode(newPasscode, t);
    if (error) return { ok: false, field: "new", message: error };
    if (String(currentPasscode) === String(newPasscode)) {
      return {
        ok: false,
        field: "new",
        message: "New Security Passcode must be different from the current one.",
      };
    }

    try {
      await changeSecurityPasscode({ currentPasscode, newPasscode, type: t });
      setPasscodeType(t);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        field: err?.field || null,
        message: err?.message || "Could not change the Security Passcode.",
      };
    }
  }, []);

  // Forgotten passcode: the account password is the identity proof, then the
  // new passcode is stored server-side. On success `hasPasscode` is already
  // true, and the lock screen verifies the new passcode to open the app.
  const resetPasscode = useCallback(async (password, newPasscode, type) => {
    const t = type || passcodeType;
    if (!String(password)) {
      return { ok: false, field: "password", message: "Enter your account password." };
    }
    const error = validateSecurityPasscode(newPasscode, t);
    if (error) return { ok: false, field: "new", message: error };

    try {
      await resetSecurityPasscode({ password, newPasscode, type: t });
      setHasPasscode(true);
      setPasscodeType(t);
      // A successful reset clears the server lockout; drop the countdown.
      setLockoutUntil(null);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        field: err?.field || null,
        message: err?.message || "Could not reset the Security Passcode.",
      };
    }
  }, []);

  useEffect(() => {
    lockRef.current = lock;
  }, [lock]);

  // Inactivity lock simulation. The setting is persisted per user, but the
  // countdown lives in this browser session only.
  useEffect(() => {
    if (loading || loadError || !automaticLockEnabled || !hasPasscode || registrationPending || locked) {
      return undefined;
    }

    const timeoutMs = automaticLockMinutes * 60 * 1000;
    let timer;
    const lockNow = () => lockRef.current?.();
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(lockNow, timeoutMs);
    };
    const meaningfulEvents = ["pointerdown", "keydown", "wheel", "touchstart"];

    for (const eventName of meaningfulEvents) {
      window.addEventListener(eventName, reset, { passive: true });
    }

    reset();

    return () => {
      window.clearTimeout(timer);
      for (const eventName of meaningfulEvents) {
        window.removeEventListener(eventName, reset);
      }
    };
  }, [automaticLockEnabled, automaticLockMinutes, hasPasscode, loadError, loading, locked, registrationPending]);

  const status = loading
    ? "loading"
    : loadError
      ? "error"
      : registrationPending || !hasPasscode
        ? "registration"
        : locked
          ? "locked"
          : "unlocked";

  const value = useMemo(() => ({
    loading,
    loadError,
    hasPasscode,
    locked,
    lockoutUntil,
    failedAttempts,
    remainingAttempts,
    lockLevel,
    lockoutDurationSeconds,
    refreshLockout,
    automaticLockEnabled,
    automaticLockMinutes,
    passcodeType,
    savePasscodeType,
    setPasscodeTypeLocal,
    saveAutomaticLockSettings,
    status,
    refreshState,
    registerPasscode,
    completeRegistration,
    unlock,
    verifyPasscode,
    lock,
    changePasscode,
    resetPasscode,
  }), [
    loading,
    loadError,
    hasPasscode,
    locked,
    lockoutUntil,
    failedAttempts,
    remainingAttempts,
    lockLevel,
    lockoutDurationSeconds,
    refreshLockout,
    automaticLockEnabled,
    automaticLockMinutes,
    passcodeType,
    savePasscodeType,
    setPasscodeTypeLocal,
    saveAutomaticLockSettings,
    status,
    refreshState,
    registerPasscode,
    completeRegistration,
    unlock,
    verifyPasscode,
    lock,
    changePasscode,
    resetPasscode,
  ]);

  return (
    <SecurityPasscodeContext.Provider value={value}>
      {children}
    </SecurityPasscodeContext.Provider>
  );
}

export function useSecurityPasscode() {
  const context = useContext(SecurityPasscodeContext);
  if (!context) {
    throw new Error("useSecurityPasscode must be used within SecurityPasscodeProvider");
  }
  return context;
}
