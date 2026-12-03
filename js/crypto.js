/* Vaultly — cryptography (WebCrypto only: PBKDF2, HKDF, AES-GCM) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const { enc, dec, concat, randomBytes, b64e, b64d, b32encode, b32decode } = VL.util;
  const subtle = () => g.crypto.subtle;

  async function pbkdf2Bits(password, salt, iterations) {
    const k = await subtle().importKey('raw', enc.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, k, 256);
    return new Uint8Array(bits);
  }

  async function hkdf(ikm, salt, info, length = 32) {
    const k = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    const bits = await subtle().deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: salt instanceof Uint8Array ? salt : enc.encode(salt), info: enc.encode(info) },
      k, length * 8);
    return new Uint8Array(bits);
  }

  /** Two-secret key derivation: master password (PBKDF2) combined with the 128-bit Secret Key. */
  async function deriveUnlockKey(password, secretKeyBytes, salt, iterations) {
    const pw = await pbkdf2Bits(password, salt, iterations);
    return hkdf(concat(pw, secretKeyBytes), salt, 'vaultly/unlock/v1', 32);
  }

  function importAes(raw, extractable = false) {
    return subtle().importKey('raw', raw, 'AES-GCM', extractable, ['encrypt', 'decrypt']);
  }

  async function seal(key, plaintext, aad) {
    const iv = randomBytes(12);
    const params = { name: 'AES-GCM', iv };
    if (aad) params.additionalData = enc.encode(aad);
    const ct = new Uint8Array(await subtle().encrypt(params, key, plaintext));
    return { iv: b64e(iv), ct: b64e(ct) };
  }

  async function open(key, sealed, aad) {
    const params = { name: 'AES-GCM', iv: b64d(sealed.iv) };
    if (aad) params.additionalData = enc.encode(aad);
    return new Uint8Array(await subtle().decrypt(params, key, b64d(sealed.ct)));
  }

  const sealJSON = (key, obj, aad) => seal(key, enc.encode(JSON.stringify(obj)), aad);
  async function openJSON(key, sealed, aad) { return JSON.parse(dec.decode(await open(key, sealed, aad))); }

  /* ---------- Secret Key (128-bit, shown as V1-XXXXXX-XXXXX-XXXXX-XXXXX-XXXXX) ---------- */
  function formatSecretKey(bytes) {
    const s = b32encode(bytes); // 26 chars
    return 'V1-' + [s.slice(0, 6), s.slice(6, 11), s.slice(11, 16), s.slice(16, 21), s.slice(21, 26)].join('-');
  }
  function generateSecretKey() {
    const bytes = randomBytes(16);
    return { bytes, text: formatSecretKey(bytes) };
  }
  function parseSecretKey(text) {
    let t = String(text || '').trim().toUpperCase().replace(/^V1[-\s]*/, '');
    t = t.replace(/[^A-Z2-7]/g, '');
    if (t.length !== 26) throw new Error('Invalid Secret Key');
    const bytes = b32decode(t);
    if (bytes.length !== 16) throw new Error('Invalid Secret Key');
    return bytes;
  }

  VL.crypto = {
    pbkdf2Bits, hkdf, deriveUnlockKey, importAes, seal, open, sealJSON, openJSON,
    generateSecretKey, formatSecretKey, parseSecretKey,
  };
})(globalThis);
