// تخزين الشاهي داخل الجوال (IndexedDB)
let opening;
function open() {
  return opening ??= new Promise((ok, no) => {
    const r = indexedDB.open('shahi', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('teas', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opening = null; no(r.error); };
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('teas', mode);
    const req = fn(t.objectStore('teas'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const allTeas = () => tx('readonly', s => s.getAll());
export const putTea = tea => tx('readwrite', s => s.put(tea));
export const putTeas = teas => tx('readwrite', s => { teas.forEach(t => s.put(t)); });
export const deleteTea = id => tx('readwrite', s => s.delete(id));
