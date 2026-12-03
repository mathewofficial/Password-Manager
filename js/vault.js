/* Vaultly — vault session, accounts and item operations
 *
 * Key hierarchy
 *   master password ─PBKDF2─┐
 *                           ├─HKDF→ Account Unlock Key (AUK) ─AES-GCM→ wraps Vault Key (VK)
 *   Secret Key (128-bit) ───┘
 *   VK (random 256-bit AES-GCM) encrypts every item individually (AAD = accountId:itemId)
 *   Optional: a device passkey (WebAuthn PRF) derives a second key that also wraps the VK.
 */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const { enc, b64e, b64d, randomBytes, uid } = VL.util;
  const C = VL.crypto;
  const ST = VL.storage;

  const COLORS = ['#3b6cf6', '#7c5cf5', '#12a36b', '#e8730c', '#e0386b', '#0e9fb5', '#b45309', '#6d28d9'];
  const TRASH_DAYS = 30;
  const state = { account: null, vk: null, items: new Map(), meta: null, corrupt: 0 };
  let failures = 0;
  let blockedUntil = 0;

  const isUnlocked = () => !!(state.vk && state.account);
  function need() { if (!isUnlocked()) throw new Error('The vault is locked.'); }
  const aadFor = (accId, id) => accId + ':' + id;
  const err = (msg, code) => Object.assign(new Error(msg), { code });

  function checkThrottle() {
    const left = Math.ceil((blockedUntil - Date.now()) / 1000);
    if (left > 0) throw err('Too many attempts. Try again in ' + left + 's.', 'THROTTLED');
  }
  function recordFailure() {
    failures++;
    if (failures >= 3) blockedUntil = Date.now() + Math.min(30, Math.pow(2, failures - 3)) * 1000;
  }

  async function unwrapVaultKey(account, password, skBytes) {
    const raw = await C.deriveUnlockKey(password, skBytes, b64d(account.kdf.salt), account.kdf.iter);
    return C.open(await C.importAes(raw), account.wrappedVK, account.id + ':vk');
  }

  /* ---------- persistence of items ---------- */
  async function persistItem(item) {
    const sealed = await C.sealJSON(state.vk, item, aadFor(state.account.id, item.id));
    await ST.putRecord({ id: item.id, accountId: state.account.id, kind: 'item', iv: sealed.iv, ct: sealed.ct, updated: item.updated });
  }
  async function persistMeta() {
    const id = 'meta:' + state.account.id;
    const sealed = await C.sealJSON(state.vk, state.meta, aadFor(state.account.id, id));
    await ST.putRecord({ id, accountId: state.account.id, kind: 'meta', iv: sealed.iv, ct: sealed.ct, updated: Date.now() });
  }

  async function load(account, vkRaw) {
    const vk = await C.importAes(vkRaw, true);
    const recs = await ST.listRecords(account.id);
    const items = new Map();
    let meta = null;
    let bad = 0;
    for (const r of recs) {
      try {
        const obj = await C.openJSON(vk, r, aadFor(account.id, r.id));
        if (r.kind === 'meta') meta = obj; else items.set(obj.id, obj);
      } catch (e) { bad++; }
    }
    state.account = account;
    state.vk = vk;
    state.items = items;
    state.meta = meta || { vaults: [{ id: 'personal', name: 'Personal' }] };
    state.corrupt = bad;
    VL.prefs.set('lastAccountId', account.id);
    // auto-purge old trash
    const cutoff = Date.now() - TRASH_DAYS * 86400000;
    for (const it of Array.from(items.values())) {
      if (it.trashed && it.trashed < cutoff) { items.delete(it.id); await ST.deleteRecord(it.id); }
    }
  }

  /* ---------- accounts ---------- */
  async function listAccounts() {
    return (await ST.listAccounts()).sort((a, b) => a.created - b.created);
  }

  async function createAccount({ name, email, password }) {
    name = String(name || '').trim();
    email = String(email || '').trim().toLowerCase();
    if (!name) throw new Error('Enter your name.');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
    if (String(password || '').length < 10) throw new Error('Your master password must be at least 10 characters.');
    const existing = await listAccounts();
    if (existing.some((a) => a.email === email)) throw new Error('An account for this email already exists on this device.');

    const id = uid('a');
    const salt = randomBytes(16);
    const iter = VL.config.kdfIterations;
    const sk = C.generateSecretKey();
    const unlockRaw = await C.deriveUnlockKey(password, sk.bytes, salt, iter);
    const vkRaw = randomBytes(32);
    const wrappedVK = await C.seal(await C.importAes(unlockRaw), vkRaw, id + ':vk');
    const account = {
      id, version: 1, name, email, color: COLORS[existing.length % COLORS.length], created: Date.now(),
      kdf: { alg: 'PBKDF2-SHA256', iter, salt: b64e(salt) }, wrappedVK, passkeys: [],
    };
    await ST.putAccount(account);
    VL.device.setSecretKey(id, sk.text);
    state.account = account;
    state.vk = await C.importAes(vkRaw, true);
    state.items = new Map();
    state.meta = { vaults: [{ id: 'personal', name: 'Personal' }] };
    state.corrupt = 0;
    await persistMeta();
    VL.prefs.set('lastAccountId', id);
    failures = 0;
    return { account, secretKey: sk.text };
  }

  async function unlock(accountId, password, secretKeyText) {
    checkThrottle();
    const account = await ST.getAccount(accountId);
    if (!account) throw new Error('That account no longer exists on this device.');
    const skText = secretKeyText || VL.device.getSecretKey(accountId);
    if (!skText) throw err('Enter your Secret Key to sign in on this device.', 'NEED_SECRET_KEY');
    let skBytes;
    try { skBytes = C.parseSecretKey(skText); } catch (e) { throw err('That Secret Key is not valid. It looks like V1-XXXXXX-XXXXX-XXXXX-XXXXX-XXXXX.', 'BAD_SECRET_KEY'); }
    let vkRaw;
    try { vkRaw = await unwrapVaultKey(account, password, skBytes); } catch (e) {
      recordFailure();
      throw err('Incorrect master password' + (secretKeyText ? ' or Secret Key' : '') + '.', 'BAD_CREDENTIALS');
    }
    failures = 0;
    if (secretKeyText) VL.device.setSecretKey(accountId, C.formatSecretKey(skBytes));
    await load(account, vkRaw);
    return account;
  }

  async function unlockWithPasskey(accountId) {
    const account = await ST.getAccount(accountId);
    if (!account) throw new Error('That account no longer exists on this device.');
    if (!account.passkeys || !account.passkeys.length) throw new Error('No passkey is set up for this account on this device.');
    const { id, prfOutput } = await VL.passkeys.unlockWithDevicePasskey(account.passkeys);
    const entry = account.passkeys.find((p) => p.id === id);
    if (!entry) throw new Error('That passkey is not registered for this account.');
    const key = await C.importAes(await C.hkdf(prfOutput, enc.encode(accountId), 'vaultly/passkey-unlock/v1', 32));
    let vkRaw;
    try { vkRaw = await C.open(key, entry.wrapped, accountId + ':vk-pk:' + id); } catch (e) { throw new Error('The passkey could not unlock this vault.'); }
    await load(account, vkRaw);
    return account;
  }

  function lock() {
    state.account = null; state.vk = null; state.items = new Map(); state.meta = null;
  }

  async function verifyMasterPassword(pw) {
    need();
    try {
      const sk = VL.device.getSecretKey(state.account.id);
      if (!sk) return false;
      await unwrapVaultKey(state.account, pw, C.parseSecretKey(sk));
      return true;
    } catch (e) { return false; }
  }

  async function changeMasterPassword(oldPw, newPw) {
    need();
    if (String(newPw).length < 10) throw new Error('Your new master password must be at least 10 characters.');
    const acc = state.account;
    const skText = VL.device.getSecretKey(acc.id);
    if (!skText) throw err('Secret Key not found on this device.', 'NEED_SECRET_KEY');
    const skBytes = C.parseSecretKey(skText);
    let vkRaw;
    try { vkRaw = await unwrapVaultKey(acc, oldPw, skBytes); } catch (e) { throw new Error('Your current master password is incorrect.'); }
    const salt = randomBytes(16);
    const iter = VL.config.kdfIterations;
    const raw = await C.deriveUnlockKey(newPw, skBytes, salt, iter);
    const wrappedVK = await C.seal(await C.importAes(raw), vkRaw, acc.id + ':vk');
    const next = Object.assign({}, acc, { kdf: { alg: 'PBKDF2-SHA256', iter, salt: b64e(salt) }, wrappedVK });
    await ST.putAccount(next);
    state.account = next;
  }

  async function updateProfile({ name }) {
    need();
    const next = Object.assign({}, state.account, { name: String(name || '').trim() || state.account.name });
    await ST.putAccount(next);
    state.account = next;
  }

  async function addDevicePasskey(label) {
    need();
    const acc = state.account;
    const { credentialId, prfSalt } = await VL.passkeys.registerDevicePasskey(acc);
    const prf = await VL.passkeys.derivePrf(credentialId, prfSalt);
    const key = await C.importAes(await C.hkdf(prf, enc.encode(acc.id), 'vaultly/passkey-unlock/v1', 32));
    const vkRaw = new Uint8Array(await g.crypto.subtle.exportKey('raw', state.vk));
    const wrapped = await C.seal(key, vkRaw, acc.id + ':vk-pk:' + credentialId);
    const entry = { id: credentialId, label: label || 'This device', prfSalt, wrapped, created: Date.now() };
    const next = Object.assign({}, acc, { passkeys: (acc.passkeys || []).concat([entry]) });
    await ST.putAccount(next);
    state.account = next;
    return entry;
  }

  async function removeDevicePasskey(id) {
    need();
    const next = Object.assign({}, state.account, { passkeys: (state.account.passkeys || []).filter((p) => p.id !== id) });
    await ST.putAccount(next);
    state.account = next;
  }

  async function deleteAccount(id) {
    if (state.account && state.account.id === id) lock();
    await ST.deleteAccount(id);
    VL.device.removeSecretKey(id);
    if (VL.prefs.get('lastAccountId') === id) VL.prefs.set('lastAccountId', null);
  }

  const getSecretKey = () => (state.account ? VL.device.getSecretKey(state.account.id) : null);

  /* ---------- items ---------- */
  function blankItem(type, vaultId) {
    const now = Date.now();
    return {
      id: uid('i'), type, vaultId: vaultId || state.meta.vaults[0].id,
      title: '', username: '', password: '', urls: [''], notes: '', totp: null, passkey: null, fields: [],
      favorite: false, trashed: null, created: now, updated: now, pwChangedAt: now, history: [],
    };
  }

  async function saveItem(item) {
    need();
    const prev = state.items.get(item.id);
    const now = Date.now();
    const next = Object.assign({}, item, { updated: now });
    if (prev) {
      if (prev.password && next.password !== prev.password) {
        next.history = [{ password: prev.password, replacedAt: now }].concat(prev.history || []).slice(0, 20);
        next.pwChangedAt = now;
      }
    } else {
      next.pwChangedAt = now;
    }
    await persistItem(next);
    state.items.set(next.id, next);
    return next;
  }

  async function setTrashed(id, on) {
    const it = state.items.get(id);
    if (!it) return;
    const next = Object.assign({}, it, { trashed: on ? Date.now() : null });
    await persistItem(next);
    state.items.set(id, next);
  }
  async function toggleFavorite(id) {
    const it = state.items.get(id);
    const next = Object.assign({}, it, { favorite: !it.favorite });
    await persistItem(next);
    state.items.set(id, next);
    return next;
  }
  async function removeItem(id) { need(); state.items.delete(id); await ST.deleteRecord(id); }
  async function emptyTrash() {
    need();
    for (const it of Array.from(state.items.values())) if (it.trashed) await removeItem(it.id);
  }
  async function duplicateItem(id) {
    const it = state.items.get(id);
    const copy = Object.assign(JSON.parse(JSON.stringify(it)), { id: uid('i'), title: it.title + ' (copy)', created: Date.now(), favorite: false, trashed: null, history: [] });
    if (copy.passkey) copy.passkey = null; // never clone a passkey credential
    return saveItem(copy);
  }

  /* ---------- vaults (collections) ---------- */
  async function addVault(name) {
    need();
    const v = { id: uid('v'), name: String(name || '').trim() || 'Untitled vault' };
    state.meta.vaults.push(v);
    await persistMeta();
    return v;
  }
  async function renameVault(id, name) {
    need();
    const v = state.meta.vaults.find((x) => x.id === id);
    if (v && String(name).trim()) { v.name = String(name).trim(); await persistMeta(); }
  }
  async function deleteVault(id) {
    need();
    if (state.meta.vaults.length < 2) throw new Error('You need at least one vault.');
    const target = state.meta.vaults.find((v) => v.id !== id).id;
    for (const it of state.items.values()) {
      if (it.vaultId === id) { await persistItem(Object.assign(it, { vaultId: target })); }
    }
    state.meta.vaults = state.meta.vaults.filter((v) => v.id !== id);
    await persistMeta();
  }

  /* ---------- backup / import ---------- */
  async function exportBackup() {
    need();
    const recs = await ST.listRecords(state.account.id);
    return {
      format: 'vaultly-backup', version: 1, exportedAt: new Date().toISOString(),
      account: Object.assign({}, state.account, { passkeys: [] }), // device passkeys are bound to this device
      records: recs,
    };
  }

  async function importBackup(obj, secretKeyText) {
    if (!obj || obj.format !== 'vaultly-backup' || !obj.account || !Array.isArray(obj.records)) throw new Error('That file is not a Vaultly backup.');
    const a = obj.account;
    if (!a.id || !a.kdf || !a.wrappedVK || !a.email) throw new Error('The backup is missing account information.');
    if (await ST.getAccount(a.id)) throw new Error('This account is already on this device.');
    let sk;
    try { sk = C.parseSecretKey(secretKeyText); } catch (e) { throw new Error('Enter the Secret Key from your Emergency Kit.'); }
    for (const r of obj.records) if (!r.id || !r.iv || !r.ct || r.accountId !== a.id) throw new Error('The backup contains an invalid record.');
    await ST.putAccount(Object.assign({}, a, { passkeys: [] }));
    await ST.putRecords(obj.records);
    VL.device.setSecretKey(a.id, C.formatSecretKey(sk));
    return a;
  }

  async function importLogins(list, vaultId) {
    need();
    let n = 0;
    for (const p of list) {
      const item = Object.assign(blankItem(p.type || 'login', vaultId), p);
      if (!item.urls || !item.urls.length) item.urls = [''];
      await saveItem(item);
      n++;
    }
    return n;
  }

  function emergencyKitHtml() {
    need();
    const a = state.account;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Vaultly Emergency Kit</title><style>' +
      'body{font:16px/1.5 system-ui,sans-serif;color:#151a27;max-width:680px;margin:40px auto;padding:0 24px}' +
      'h1{font-size:28px;margin:0 0 4px}.sub{color:#667085;margin:0 0 28px}' +
      '.box{border:2px solid #151a27;border-radius:14px;padding:20px 24px;margin:18px 0}' +
      '.lbl{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#667085;margin-bottom:6px}' +
      '.val{font:600 22px ui-monospace,Menlo,Consolas,monospace;word-break:break-all}.line{border-bottom:2px dashed #98a2b3;height:34px}' +
      'ol{padding-left:20px;color:#344054}@media print{body{margin:0}}' +
      '</style></head><body><h1>Vaultly Emergency Kit</h1><p class="sub">Generated ' + esc(new Date().toLocaleDateString()) + '</p>' +
      '<div class="box"><div class="lbl">Name</div><div class="val">' + esc(a.name) + '</div></div>' +
      '<div class="box"><div class="lbl">Email</div><div class="val">' + esc(a.email) + '</div></div>' +
      '<div class="box"><div class="lbl">Secret Key</div><div class="val">' + esc(getSecretKey() || '') + '</div></div>' +
      '<div class="box"><div class="lbl">Master password (write it here by hand)</div><div class="line"></div></div>' +
      '<ol><li>Print this page and keep it somewhere safe, away from your computer.</li>' +
      '<li>Do not store the digital copy next to your encrypted backups.</li>' +
      '<li>You need your Secret Key and master password to sign in on a new device. Nobody can recover them for you.</li></ol></body></html>';
  }

  VL.vault = {
    isUnlocked, current: () => state.account, items: () => Array.from(state.items.values()),
    getItem: (id) => state.items.get(id), vaults: () => (state.meta ? state.meta.vaults : []), corrupt: () => state.corrupt,
    listAccounts, createAccount, unlock, unlockWithPasskey, lock, verifyMasterPassword, changeMasterPassword, updateProfile,
    addDevicePasskey, removeDevicePasskey, deleteAccount, getSecretKey,
    blankItem, saveItem, setTrashed, toggleFavorite, removeItem, emptyTrash, duplicateItem,
    addVault, renameVault, deleteVault, exportBackup, importBackup, importLogins, emergencyKitHtml,
    TRASH_DAYS,
  };
})(globalThis);
