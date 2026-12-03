/* Vaultly — encrypted-at-rest storage (IndexedDB, with an in-memory fallback) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});

  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const doneP = (t) => new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Transaction aborted'));
  });

  let dbPromise = null;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((res, rej) => {
      const r = g.indexedDB.open('vaultly', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('accounts', { keyPath: 'id' });
        db.createObjectStore('items', { keyPath: 'id' }).createIndex('accountId', 'accountId');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('Database blocked'));
    });
    return dbPromise;
  }

  const idb = {
    async getAccounts() { const db = await openDb(); return reqP(db.transaction('accounts').objectStore('accounts').getAll()); },
    async getAccount(id) { const db = await openDb(); return reqP(db.transaction('accounts').objectStore('accounts').get(id)); },
    async putAccount(a) { const db = await openDb(); const t = db.transaction('accounts', 'readwrite'); t.objectStore('accounts').put(a); return doneP(t); },
    async records(accountId) { const db = await openDb(); return reqP(db.transaction('items').objectStore('items').index('accountId').getAll(accountId)); },
    async putRecords(list) {
      const db = await openDb();
      const t = db.transaction('items', 'readwrite');
      for (const r of list) t.objectStore('items').put(r);
      return doneP(t);
    },
    async delRecord(id) { const db = await openDb(); const t = db.transaction('items', 'readwrite'); t.objectStore('items').delete(id); return doneP(t); },
    async delAccount(id) {
      const db = await openDb();
      const t = db.transaction(['accounts', 'items'], 'readwrite');
      t.objectStore('accounts').delete(id);
      const items = t.objectStore('items');
      const keys = items.index('accountId').getAllKeys(id);
      keys.onsuccess = () => { for (const k of keys.result) items.delete(k); };
      return doneP(t);
    },
  };

  const memAccounts = new Map();
  const memItems = new Map();
  const mem = {
    async getAccounts() { return Array.from(memAccounts.values()); },
    async getAccount(id) { return memAccounts.get(id); },
    async putAccount(a) { memAccounts.set(a.id, JSON.parse(JSON.stringify(a))); },
    async records(accountId) { return Array.from(memItems.values()).filter((r) => r.accountId === accountId).map((r) => JSON.parse(JSON.stringify(r))); },
    async putRecords(list) { for (const r of list) memItems.set(r.id, JSON.parse(JSON.stringify(r))); },
    async delRecord(id) { memItems.delete(id); },
    async delAccount(id) {
      memAccounts.delete(id);
      for (const [k, r] of memItems) if (r.accountId === id) memItems.delete(k);
    },
  };

  let backend = null;
  async function B() {
    if (backend) return backend;
    try {
      if (!g.indexedDB) throw new Error('no indexedDB');
      await openDb();
      backend = idb;
      VL.storage.persistent = true;
    } catch (e) {
      backend = mem;
      VL.storage.persistent = false;
    }
    return backend;
  }

  VL.storage = {
    persistent: true,
    async init() { await B(); return VL.storage.persistent; },
    async listAccounts() { return (await B()).getAccounts(); },
    async getAccount(id) { return (await B()).getAccount(id); },
    async putAccount(a) { return (await B()).putAccount(a); },
    async listRecords(accountId) { return (await B()).records(accountId); },
    async putRecord(r) { return (await B()).putRecords([r]); },
    async putRecords(list) { return (await B()).putRecords(list); },
    async deleteRecord(id) { return (await B()).delRecord(id); },
    async deleteAccount(id) { return (await B()).delAccount(id); },
  };
})(globalThis);
