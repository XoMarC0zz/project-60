// On-device storage (IndexedDB). `kv` holds the one state object; `photos`
// holds progress pictures as image blobs. Nothing leaves the phone.

let dbp;
function open() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('project60', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), rq = fn(t.objectStore(store));
    t.oncomplete = () => res(rq?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
const api = store => ({
  get: k => tx(store, 'readonly', s => s.get(k)),
  set: (k, v) => tx(store, 'readwrite', s => s.put(v, k)),
  del: k => tx(store, 'readwrite', s => s.delete(k)),
  keys: () => tx(store, 'readonly', s => s.getAllKeys()),
  clear: () => tx(store, 'readwrite', s => s.clear()),
});
export const kv = api('kv');
export const photos = api('photos');
