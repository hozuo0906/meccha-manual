const DB_NAME = "meccha-manual-guest";
const DB_VERSION = 1;
const STORE = "drafts";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(mode, action, source) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const store = transaction.objectStore(STORE);
      let result;
      function run(current) {
        try {
          const request = action(store, current);
          request.onsuccess = () => { result = request.result; };
          request.onerror = () => reject(request.error);
        } catch (error) {
          reject(error);
          transaction.abort();
        }
      }
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
      if (!source) return run();
      // Keep the source check and the write in one transaction, including
      // "copy as new". Old drafts have no revision until the first edit.
      const read = store.get(source.id);
      read.onsuccess = () => {
        if (!read.result || (read.result.localRevision ?? null) !== source.revision) {
          reject(new Error("DRAFT_CONFLICT"));
          transaction.abort();
          return;
        }
        run(read.result);
      };
    });
  } finally {
    db.close();
  }
}

export const draftStore = {
  // Check write access without updating any existing draft or its revision.
  probe: (id, signal) => transact("readwrite", (store) => {
    if (signal.aborted || store.keyPath !== "id") throw new Error("CAPTURE_STORAGE_UNAVAILABLE");
    store.add({ id });
    return store.delete(id);
  }),
  add: (draft, source) => transact("readwrite", (store) => store.add(draft), source),
  get: (id) => transact("readonly", (store) => store.get(id)),
  put: (draft, source) => transact("readwrite", (store, current) => {
    // Output preflight must test writable storage without adopting stale
    // content or invalidating an Office handoff running in another tab.
    if (source?.viewOnly) return store.put({ ...current, editorState: draft.editorState });
    // The cloud receipt can arrive independently of local content edits.
    const receipt = current?.cloudRef;
    if (receipt && (!draft.cloudRef || Date.parse(receipt.updatedAt) > Date.parse(draft.cloudRef.updatedAt))) {
      return store.put({ ...draft, cloudRef: receipt });
    }
    return store.put(draft);
  }, source),
  list: () => transact("readonly", (store) => store.getAll())
};
