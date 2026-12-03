// Node smoke test for Vaultly core modules
const fs = require('fs');
const vm = require('vm');
const path = require('path').join(__dirname, '..', 'js') + '/';
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
for (const f of ['util', 'crypto', 'totp', 'generator', 'strength', 'passkeys', 'storage', 'vault', 'watchtower', 'csv']) {
  vm.runInThisContext(fs.readFileSync(path + f + '.js', 'utf8'), { filename: f + '.js' });
}
const VL = globalThis.VL;
VL.config.kdfIterations = 1000; // fast for tests
let fails = 0;
const ok = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) fails++; };

(async () => {
  // --- TOTP: RFC 6238 Appendix B vectors (8 digits)
  const b32 = (s) => VL.util.b32encode(new TextEncoder().encode(s));
  const s1 = b32('12345678901234567890');
  const s256 = b32('12345678901234567890123456789012');
  const s512 = b32('1234567890123456789012345678901234567890123456789012345678901234');
  ok('TOTP SHA1 t=59', (await VL.totp.generate({ secret: s1, algo: 'SHA1', digits: 8 }, 59000)) === '94287082');
  ok('TOTP SHA256 t=59', (await VL.totp.generate({ secret: s256, algo: 'SHA256', digits: 8 }, 59000)) === '46119246');
  ok('TOTP SHA512 t=59', (await VL.totp.generate({ secret: s512, algo: 'SHA512', digits: 8 }, 59000)) === '90693936');
  ok('TOTP SHA1 t=1111111109', (await VL.totp.generate({ secret: s1, algo: 'SHA1', digits: 8 }, 1111111109000)) === '07081804');
  ok('TOTP SHA1 t=20000000000', (await VL.totp.generate({ secret: s1, algo: 'SHA1', digits: 8 }, 20000000000000)) === '65353130');
  const u = VL.totp.parseURI('otpauth://totp/GitHub:octo%40cat.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&digits=6&period=30&algorithm=SHA1');
  ok('parseURI', u.issuer === 'GitHub' && u.account === 'octo@cat.com' && u.secret === 'JBSWY3DPEHPK3PXP');
  ok('buildURI roundtrip', VL.totp.parseURI(VL.totp.buildURI(u)).secret === u.secret);
  ok('known secret code is 6 digits', /^\d{6}$/.test(await VL.totp.generate(u)));

  // --- Secret key
  const sk = VL.crypto.generateSecretKey();
  ok('secret key roundtrip', Buffer.from(VL.crypto.parseSecretKey(sk.text)).equals(Buffer.from(sk.bytes)), sk.text);
  ok('secret key tolerant parsing', Buffer.from(VL.crypto.parseSecretKey(sk.text.toLowerCase().replace(/-/g, ' '))).equals(Buffer.from(sk.bytes)));

  // --- Generator / strength
  const p = VL.generator.password({ length: 24 });
  ok('password length + classes', p.value.length === 24 && /[a-z]/.test(p.value) && /[A-Z]/.test(p.value) && /\d/.test(p.value) && /[^A-Za-z0-9]/.test(p.value));
  const pp = VL.generator.passphrase({ words: 6 });
  ok('passphrase words', pp.value.split('-').length === 6, pp.value + ' ' + pp.bits.toFixed(0) + ' bits');
  ok('strength: common', VL.strength.estimate('password1').score === 0);
  ok('strength: weak short', VL.strength.estimate('abc123xy').score <= 1, VL.strength.estimate('abc123xy').bits.toFixed(1));
  ok('strength: generated strong', VL.strength.estimate(p.value).score >= 3);
  ok('strength: passphrase fair+', VL.strength.estimate(pp.value).score >= 2);

  // --- Passkeys
  const pk = await VL.passkeys.createStoredPasskey({ rpId: 'https://www.Example.com/login', username: 'me@example.com' });
  ok('rpId normalised', pk.rpId === 'example.com');
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const asr = await VL.passkeys.signAssertion(pk, challenge);
  const v = await VL.passkeys.verifyAssertion(pk.publicKeyJwk, asr, { challenge, rpId: 'example.com', origin: 'https://example.com' });
  ok('passkey assertion verifies', v.ok, JSON.stringify(v.checks.map((c) => c[1])));
  const bad = await VL.passkeys.verifyAssertion(pk.publicKeyJwk, asr, { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: 'example.com', origin: 'https://example.com' });
  ok('wrong challenge is rejected', !bad.ok);
  const raw = crypto.getRandomValues(new Uint8Array(64)); raw[0] = 0; raw[32] = 0xff;
  ok('DER <-> raw roundtrip', Buffer.from(VL.passkeys.derToRaw(VL.passkeys.rawToDer(raw))).equals(Buffer.from(raw)));

  // --- Vault lifecycle
  const { account, secretKey } = await VL.vault.createAccount({ name: 'Ada', email: 'ADA@example.com', password: 'correct horse battery' });
  ok('account created + unlocked', VL.vault.isUnlocked() && account.email === 'ada@example.com');
  const it = VL.vault.blankItem('login');
  Object.assign(it, { title: 'GitHub', username: 'ada', password: 'hunter2hunter2', urls: ['github.com'], totp: u });
  const saved = await VL.vault.saveItem(it);
  const it2 = VL.vault.blankItem('login'); Object.assign(it2, { title: 'Other', password: 'hunter2hunter2' });
  await VL.vault.saveItem(it2);
  await VL.vault.saveItem(Object.assign({}, saved, { password: 'new-password-123' }));
  ok('password history kept', VL.vault.getItem(saved.id).history.length === 1);
  VL.vault.lock();
  ok('locked', !VL.vault.isUnlocked() && VL.vault.items().length === 0);
  let threw = false;
  try { await VL.vault.unlock(account.id, 'wrong password!!'); } catch (e) { threw = e.code === 'BAD_CREDENTIALS'; }
  ok('wrong password rejected', threw);
  await VL.vault.unlock(account.id, 'correct horse battery');
  ok('items restored after unlock', VL.vault.items().length === 2 && VL.vault.getItem(saved.id).password === 'new-password-123');
  const wt = VL.watchtower.analyze(VL.vault.items());
  ok('watchtower runs', wt.total === 2 && typeof wt.score === 'number', JSON.stringify({ weak: wt.weak.length, reused: wt.reusedCount, score: wt.score }));

  // change master password
  await VL.vault.changeMasterPassword('correct horse battery', 'a brand new master password');
  VL.vault.lock();
  let oldFails = false; try { await VL.vault.unlock(account.id, 'correct horse battery'); } catch (e) { oldFails = true; }
  await VL.vault.unlock(account.id, 'a brand new master password');
  ok('master password change', oldFails && VL.vault.isUnlocked());

  // backup + restore to a "new device"
  const backup = JSON.parse(JSON.stringify(await VL.vault.exportBackup()));
  await VL.vault.deleteAccount(account.id);
  ok('account deleted', (await VL.vault.listAccounts()).length === 0 && !VL.device.getSecretKey(account.id));
  await VL.vault.importBackup(backup, secretKey);
  await VL.vault.unlock(account.id, 'a brand new master password');
  ok('backup restored', VL.vault.items().length === 2);

  // missing secret key on new device
  store['vaultly.sk.' + account.id] && delete store['vaultly.sk.' + account.id];
  VL.vault.lock();
  let needSk = false; try { await VL.vault.unlock(account.id, 'a brand new master password'); } catch (e) { needSk = e.code === 'NEED_SECRET_KEY'; }
  ok('Secret Key required when not on device', needSk);
  await VL.vault.unlock(account.id, 'a brand new master password', secretKey);
  ok('unlock with typed Secret Key', VL.vault.isUnlocked());

  // CSV
  const rows = VL.csv.parse('Title,URL,Username,Password,Notes\r\n"Quote ""Inc""",https://a.com,bob,"p,w",line\r\nB,b.com,x,y,');
  const logins = VL.csv.toLogins(rows);
  ok('csv parse', logins.length === 2 && logins[0].title === 'Quote "Inc"' && logins[0].password === 'p,w');
  ok('csv formula guard', VL.csv.stringify([['=1+1']]).startsWith("'="));
  ok('emergency kit includes key', VL.vault.emergencyKitHtml().includes(secretKey));

  console.log(fails ? `\n${fails} FAILED` : '\nAll core tests passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
