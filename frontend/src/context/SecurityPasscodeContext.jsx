import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { validateSecurityPasscode } from "../utils/securityPasscode";
import {
  changeSecurityPasscode,
  getSecurityPasscodeState,
  registerSecurityPasscode,
  updateSecurityLockSettings,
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
  const [automaticLockEnabled, setAutomaticLockEnabled] = useState(true);
  const [automaticLockMinutes, setAutomaticLockMinutesState] = useState(DEFAULT_AUTO_LOCK_MINUTES);
  const lockRef = useRef(null);

  const applyLoadedState = useCallback((state) => {
    setHasPasscode(Boolean(state?.hasPasscode));
    setAutomaticLockEnabled(state?.automaticLockEnabled !== false);
    setAutomaticLockMinutesState(
      Number.isFinite(Number(state?.automaticLockMinutes)) && Number(state.automaticLockMinutes) > 0
        ? Number(state.automaticLockMinutes)
        : DEFAULT_AUTO_LOCK_MINUTES,
    );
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

  const registerPasscode = useCallback(async (value) => {
    const error = validateSecurityPasscode(value);
    if (error) return { ok: false, message: error };

    try {
      await registerSecurityPasscode(value);
      setHasPasscode(true);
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

  const unlock = useCallback(async (value) => {
    try {
      const result = await verifySecurityPasscode(value);
      if (!result.ok) return result;
      setLocked(false);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err?.message || "Could not verify the Security Passcode." };
    }
  }, []);

  // Boolean check for confirmation dialogs (permanent delete, cleanup).
  // A wrong passcode resolves false; a server/network problem throws so the
  // dialog can show the actual reason instead of "incorrect".
  const verifyPasscode = useCallback(async (value) => {
    const result = await verifySecurityPasscode(value);
    return result.ok;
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

  const changePasscode = useCallback(async (currentPasscode, newPasscode) => {
    const error = validateSecurityPasscode(newPasscode);
    if (error) return { ok: false, field: "new", message: error };
    if (String(currentPasscode) === String(newPasscode)) {
      return {
        ok: false,
        field: "new",
        message: "New Security Passcode must be different from the current one.",
      };
    }

    try {
      await changeSecurityPasscode({ currentPasscode, newPasscode });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        field: err?.field || null,
        message: err?.message || "Could not change the Security Passcode.",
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
    automaticLockEnabled,
    automaticLockMinutes,
    saveAutomaticLockSettings,
    status,
    refreshState,
    registerPasscode,
    completeRegistration,
    unlock,
    verifyPasscode,
    lock,
    changePasscode,
  }), [
    loading,
    loadError,
    hasPasscode,
    locked,
    automaticLockEnabled,
    automaticLockMinutes,
    saveAutomaticLockSettings,
    status,
    refreshState,
    registerPasscode,
    completeRegistration,
    unlock,
    verifyPasscode,
    lock,
    changePasscode,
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
