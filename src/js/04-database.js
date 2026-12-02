/* ------------------------------------------------------------------ */
/* 4. IndexedDB layer                                                  */
/* ------------------------------------------------------------------ */
const DB_NAME = 'ali-kb';
const DB_VER = 1;
let db = null;

function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      const mk = (name, opts, idx) => {
        if (d.objectStoreNames.contains(name)) return;
        const s = d.createObjectStore(name, opts);
        (idx || []).forEach(([n, k, o]) => s.createIndex(n, k, o || {}));
      };
      mk('documents', { keyPath: 'id' }, [
        ['contentHash', 'contentHash', { unique: false }],
        ['sourceKey', 'sourceKey', { unique: false }],
        ['createdAt', 'createdAt'],
        ['lang', 'lang'],
        ['status', 'status']
      ]);
      mk('content', { keyPath: 'id' });
      mk('chunks', { keyPath: 'id' }, [['docId', 'docId']]);
      mk('settings', { keyPath: 'k' });
      mk('tools', { keyPath: 'id' });
      mk('audit', { keyPath: 'id', autoIncrement: true }, [['ts', 'ts']]);
      mk('answers', { keyPath: 'id' }, [['createdAt', 'createdAt']]);
      mk('meta', { keyPath: 'k' });
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

function tx(store, mode = 'readonly') {
  return db.transaction(store, mode).objectStore(store);
}
function reqP(r) {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const idbGet = (s, k) => reqP(tx(s).get(k));
const idbAll = s => reqP(tx(s).getAll());
const idbPut = (s, v) => reqP(tx(s, 'readwrite').put(v));
const idbDel = (s, k) => reqP(tx(s, 'readwrite').delete(k));
const idbClear = s => reqP(tx(s, 'readwrite').clear());
const idbCount = s => reqP(tx(s).count());

/** Multi-store atomic write: every op succeeds, or none is applied.
    ops = [{store, type:'put'|'delete'|'clear', value|key}] */
function atomic(ops) {
  return new Promise((resolve, reject) => {
    const stores = [...new Set(ops.map(o => o.store))];
    const txn = db.transaction(stores, 'readwrite');
    txn.oncomplete = () => resolve(true);
    txn.onabort = () => reject(txn.error || new Error('transaction aborted'));
    try {
      for (const op of ops) {
        const store = txn.objectStore(op.store);
        if (op.type === 'put') store.put(op.value);
        else if (op.type === 'delete') store.delete(op.key);
        else if (op.type === 'clear') store.clear();
        else throw new Error('unknown operation: ' + op.type);
      }
    } catch (error) {
      // A synchronous throw would otherwise let the earlier writes commit.
      txn.onabort = null;
      txn.abort();
      reject(error);
    }
  });
}
