// Local, per-user draft persistence for long forms (IndexedDB).
//
// The Employee Add Form collects dozens of fields; a crash mid-entry should
// never lose what the user typed. Drafts are keyed by
// `${userEmail}|${formKey}` so one device can hold drafts for different
// accounts without leaking either, they expire after TRANSLATION_HOURS of
// inactivity (overridable via localStorage "hris.draftTtlHours" for
// demos/testing), and they are purged on logout and at app start.
//
// IndexedDB (not localStorage) because drafts hold full form objects and
// localStorage-onquota failures would silently break the app's other keys.
const DB_NAME = "hris_drafts";
const DB_VERSION = 1;
const STORE = "drafts";

// Default: 24 hours of inactivity. Overridable per device for demos:
//   localStorage.setItem("hris.draftTtlHours", "2")
const DEFAULT_TTL_HOURS = 24;
export function draftTtlMs() {
  const override = Number(localStorage.getItem("hris.draftTtlHours"));
  const hours = Number.isFinite(override) && override > 0 ? override : DEFAULT_TTL_HOURS;
  return hours * 60 * 60 * 1000;
}

// Transport/storage failures must never break the form itself: every call
// resolves (never rejects), and callers treat null/false as "no draft".
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE)) {
            request.result.createObjectStore(STORE, { keyPath: "key" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null); // storage unavailable
<<<<<<< HEAD
=======
        request.onblocked = () => resolve(null); // version change blocked; never hang
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
      } catch {
        resolve(null);
      }
    });
  }
  if (!dbPromise) return Promise.resolve(null);
  return dbPromise;
}

function runSingle(operation) {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(null);
        const tx = db.transaction(STORE, "readwrite");
        const request = operation(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      }),
  );
}

export function draftKey(userEmail, formKey) {
  return `${userEmail}|${formKey}`;
}

function isExpired(record) {
  return !record || Date.now() - record.updatedAt > draftTtlMs();
}

function normalizedDraftValue(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value.map(normalizedDraftValue).filter(Boolean).join("\u001f");
  }
  return String(value);
}

// A draft is only worth keeping when at least one field holds a value that
// differs from the form's blank shape. The blank shape is supplied by the
// form (citizenship defaults to "Filipino", for example) so a populated
// default is never mistaken for something the user typed.
export function hasDraftContent(value, emptyValue = {}) {
  if (!value || typeof value !== "object") return false;
  const keys = new Set([...Object.keys(value), ...Object.keys(emptyValue)]);
  for (const key of keys) {
    if (
      normalizedDraftValue(value[key]) !==
      normalizedDraftValue(emptyValue[key])
    ) {
      return true;
    }
  }
  return false;
}

export async function getDraft(userEmail, formKey, emptyValue) {
  const record = await runSingle((store) => store.get(draftKey(userEmail, formKey)));
  if (!record) return null;
  if (isExpired(record) || !hasDraftContent(record.value, emptyValue)) {
    await runSingle((store) => store.delete(record.key));
    return null;
  }
  return record;
}

export async function saveDraft(userEmail, formKey, value, emptyValue) {
  if (!hasDraftContent(value, emptyValue)) {
    await deleteDraft(userEmail, formKey);
    return null;
  }
  const record = {
    key: draftKey(userEmail, formKey),
    userEmail,
    formKey,
    value,
    updatedAt: Date.now(),
  };
  await runSingle((store) => store.put(record));
  return record;
}

export async function deleteDraft(userEmail, formKey) {
  await runSingle((store) => store.delete(draftKey(userEmail, formKey)));
}

// Sign-out: that account's drafts are gone from this device, other accounts'
// drafts stay.
export async function purgeUserDrafts(userEmail) {
  if (!userEmail) return;
  const records = await runSingle((store) => store.getAll());
  for (const record of records || []) {
    if (record.userEmail === userEmail) {
      await runSingle((store) => store.delete(record.key));
    }
  }
}

// App start / low-frequency timer: expiry is purely time-based — drafts
// belong to their owner account, not to whoever is sitting at the device, so
// nothing is dropped just because a different user is signed in.
export async function purgeExpiredDrafts() {
  const records = await runSingle((store) => store.getAll());
  for (const record of records || []) {
    if (isExpired(record)) {
      await runSingle((store) => store.delete(record.key));
    }
  }
}
