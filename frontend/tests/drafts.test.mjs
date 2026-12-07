import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Minimal IndexedDB + localStorage shims shaped exactly after how
// utils/drafts.js consumes the APIs (open/upgrade, get/put/delete/getAll
// request objects with onsuccess/onerror + result). Maps-backed, synchronous.
function installShims() {
  const buckets = new Map(); // dbName -> { stores: Map(storeName -> Map) }

  function makeRequest(receiver) {
    const request = {};
    queueMicrotask(() => {
      try {
        request.result = receiver();
      } catch (error) {
        if (request.onerror) request.onerror({ error });
        return;
      }
      if (request.onsuccess) request.onsuccess();
    });
    return request;
  }

  globalThis.localStorage = {
    store: new Map(),
    getItem(key) { return this.store.has(key) ? this.store.get(key) : null; },
    setItem(key, value) { this.store.set(key, String(value)); },
    removeItem(key) { this.store.delete(key); },
  };

  globalThis.indexedDB = {
    open(name, version) {
      const request = {};
      const dbAlreadyExisted = buckets.has(name);
      const bucket = { stores: dbAlreadyExisted ? buckets.get(name).stores : new Map() };
      buckets.set(name, bucket);
      const database = {
        objectStoreNames: {
          contains: (storeName) => bucket.stores.has(storeName),
        },
        createObjectStore(storeName, options) {
          const rows = new Map();
          const store = {
            get(key) {
              return makeRequest(() => {
                const record = rows.get(key);
                return record ? { ...record } : undefined;
              });
            },
            put(record) {
              return makeRequest(() => rows.set(record[options.keyPath], { ...record }) && record[options.keyPath]);
            },
            delete(key) {
              return makeRequest(() => rows.delete(key));
            },
            getAll() {
              return makeRequest(() => [...rows.values()].map((row) => ({ ...row })));
            },
          };
          bucket.stores.set(storeName, store);
          return store;
        },
        transaction(storeName) {
          const getObjectStore = () => bucket.stores.get(storeName);
          return { objectStore: getObjectStore };
        },
      };
      queueMicrotask(() => {
        request.result = database;
        if (!dbAlreadyExisted && request.onupgradeneeded) request.onupgradeneeded();
        if (request.onsuccess) request.onsuccess();
      });
      return request;
    },
  };
}

test("drafts: empty or default-only forms are never kept", async () => {
  installShims();
  const { hasDraftContent, getDraft, saveDraft } = await import("../src/utils/drafts.js");

  // The blank shape carries a default citizenship: it is not user input.
  const blank = {
    lastName: "",
    firstName: "",
    sex: "",
    citizenship: "Filipino",
    plantillaId: "",
    step: "",
    maidenFirstName: "",
    selections: [],
  };

  assert.equal(hasDraftContent(blank, blank), false);
  assert.equal(hasDraftContent({ ...blank, firstName: "   " }, blank), false);
  assert.equal(hasDraftContent({ ...blank, sex: null }, blank), false);
  assert.equal(hasDraftContent({ ...blank, plantillaId: undefined }, blank), false);
  assert.equal(hasDraftContent({ ...blank, firstName: "JUAN" }, blank), true);
  assert.equal(hasDraftContent({ ...blank, citizenship: "Japanese" }, blank), true);
  assert.equal(hasDraftContent({ ...blank, selections: ["Male"] }, blank), true);

  const email = "empty@x.test";
  await saveDraft(email, "employee-add", { firstName: "JUAN" }, blank);
  assert.ok(await getDraft(email, "employee-add", blank), "a real draft survives");

  await saveDraft(email, "employee-add", blank, blank);
  assert.equal(
    await getDraft(email, "employee-add", blank),
    null,
    "clearing every field deletes the stored draft",
  );

  // A draft written before this fix still holds a blank object: reading it
  // with the blank shape must discard it, not show the restore prompt.
  await saveDraft(email, "contract-add", blank);
  assert.equal(await getDraft(email, "contract-add", blank), null);
  assert.equal(await getDraft(email, "contract-add"), null, "and remove it from storage");
});

test("drafts: both add forms pass their blank shape to the shared hook", () => {
  const read = (rel) =>
    readFileSync(new URL(rel, import.meta.url), "utf8");
  const employee = read("../src/components/plantilla/Addform.jsx");
  const contract = read("../src/components/contracts/ContractServiceAddForm.jsx");

  assert.match(employee, /useDraft\(\{[\s\S]*?emptyData:\s*initialFormData/);
  assert.match(contract, /useDraft\(\{[\s\S]*?emptyData:\s*initialContractFormData/);
});

test("drafts: round-trip save/get, expiry purge, user purge, delete", async () => {
  installShims();
  const drafts = await import("../src/utils/drafts.js");

  // Round trip.
  const saved = await drafts.saveDraft("a@x.test", "employee-add", { lastName: "Dela Cruz" });
  assert.ok(saved.updatedAt > 0);
  const fetched = await drafts.getDraft("a@x.test", "employee-add");
  assert.deepEqual(fetched.value, { lastName: "Dela Cruz" });
  assert.equal(fetched.userEmail, "a@x.test");
  assert.ok(await drafts.getDraft("nobody@x.test", "employee-add") === null);

  // Drafts are isolated per user for the same form.
  await drafts.saveDraft("b@x.test", "employee-add", { lastName: "Santos" });
  assert.equal((await drafts.getDraft("a@x.test", "employee-add")).value.lastName, "Dela Cruz");
  assert.equal((await drafts.getDraft("b@x.test", "employee-add")).value.lastName, "Santos");

  // 24h inactivity TTL (default config).
  assert.equal(drafts.draftTtlMs(), 24 * 60 * 60 * 1000);
  localStorage.setItem("hris.draftTtlHours", "2");
  assert.equal(drafts.draftTtlMs(), 2 * 60 * 60 * 1000);
  localStorage.removeItem("hris.draftTtlHours");

  // Expiry: TTL of ~0 hours via 0.00001h (36ms), then age the record.
  localStorage.setItem("hris.draftTtlHours", "0.00001");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(await drafts.getDraft("a@x.test", "employee-add"), null, "expired draft reads as none");
  await drafts.purgeExpiredDrafts();
  assert.equal(await drafts.getDraft("b@x.test", "employee-add"), null, "both records expired by now");
  localStorage.removeItem("hris.draftTtlHours");

  // purgeUserDrafts removes only that account's drafts.
  await drafts.saveDraft("a@x.test", "employee-add", { lastName: "Dela Cruz" });
  await drafts.saveDraft("b@x.test", "employee-add", { lastName: "Santos" });
  await drafts.saveDraft("a@x.test", "contract-add", { employer: "LTO" });
  await drafts.purgeUserDrafts("a@x.test");
  assert.equal(await drafts.getDraft("a@x.test", "employee-add"), null);
  assert.equal(await drafts.getDraft("a@x.test", "contract-add"), null);
  assert.equal((await drafts.getDraft("b@x.test", "employee-add")).value.lastName, "Santos");

  // Direct delete.
  await drafts.deleteDraft("b@x.test", "employee-add");
  assert.equal(await drafts.getDraft("b@x.test", "employee-add"), null);
});

// The COS Add form stores its draft under "contract-add"; the Employee Add
// form uses "employee-add". One must never overwrite or resurrect the other.
test("drafts: Contract of Service draft is isolated from the Employee draft", async () => {
  installShims();
  const drafts = await import("../src/utils/drafts.js");

  await drafts.saveDraft("a@x.test", "employee-add", { lastName: "Dela Cruz" });
  await drafts.saveDraft("a@x.test", "contract-add", {
    last_name: "Reyes",
    employment_status_name: "Job Order",
    contract_start: "2026-11-02",
  });

  const contractDraft = await drafts.getDraft("a@x.test", "contract-add");
  assert.equal(contractDraft.value.last_name, "Reyes");
  assert.equal(contractDraft.value.employment_status_name, "Job Order");
  assert.equal(
    (await drafts.getDraft("a@x.test", "employee-add")).value.lastName,
    "Dela Cruz",
    "saving a COS draft leaves the employee draft untouched",
  );

  // Updating the COS draft replaces it instead of piling up records.
  await drafts.saveDraft("a@x.test", "contract-add", { last_name: "Reyes", position: "Clerk" });
  assert.equal((await drafts.getDraft("a@x.test", "contract-add")).value.position, "Clerk");

  // Other accounts cannot see it.
  assert.equal(await drafts.getDraft("b@x.test", "contract-add"), null);

  // Discarding removes only the COS draft.
  await drafts.deleteDraft("a@x.test", "contract-add");
  assert.equal(await drafts.getDraft("a@x.test", "contract-add"), null);
  assert.ok(await drafts.getDraft("a@x.test", "employee-add"));
});
