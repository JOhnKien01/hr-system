// A one-slot lock for "one request at a time".
//
// React state is too late to stop a second click in the same tick: two
// onClick handlers can both read `busy === false` before either re-renders.
// This lock decides synchronously, so the second attempt is rejected no
// matter how fast the user clicks or presses Enter.
//
//   const lock = useRef(createSubmitLock()).current;
//   if (!lock.start()) return;   // already running
//   try { ... } finally { lock.finish(); }

export function createSubmitLock() {
  let inFlight = false;

  return {
    get busy() {
      return inFlight;
    },
    /** @returns {boolean} true when the caller may proceed, false when a request is already running. */
    start() {
      if (inFlight) return false;
      inFlight = true;
      return true;
    },
    /** Releases the lock. Always call this, even on error. */
    finish() {
      inFlight = false;
    },
  };
}
