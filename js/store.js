// Key-value storage in IndexedDB (localStorage is too small for images).
// Keys: 'project' (the design) and 'apiKey' (kept apart so it never ends up in an export).
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('webmaker', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function getItem(key) {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const req = conn.transaction('kv').objectStore('kv').get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function setItem(key, value) {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

export const loadProject = () => getItem('project');
export const saveProject = (project) => setItem('project', project);
