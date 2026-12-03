/* Vaultly — Watchtower: weak / reused / old / insecure passwords and optional breach check */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const { enc, hex } = VL.util;
  const OLD_DAYS = 365;

  function analyze(items) {
    const logins = items.filter((i) => i.type === 'login' && !i.trashed && i.password);
    const weak = [];
    const byPw = new Map();
    const old = [];
    const insecure = [];
    const no2fa = [];
    const cutoff = Date.now() - OLD_DAYS * 86400000;
    for (const it of logins) {
      const s = VL.strength.estimate(it.password);
      if (s.score <= 1) weak.push({ item: it, strength: s });
      if (!byPw.has(it.password)) byPw.set(it.password, []);
      byPw.get(it.password).push(it);
      if ((it.pwChangedAt || it.created) < cutoff) old.push(it);
      if ((it.urls || []).some((u) => /^http:\/\//i.test((u || '').trim()))) insecure.push(it);
      if (!it.totp && (it.urls || []).some((u) => (u || '').trim())) no2fa.push(it);
    }
    const reusedGroups = Array.from(byPw.values()).filter((a) => a.length > 1);
    const reusedCount = reusedGroups.reduce((n, a) => n + a.length, 0);

    let score = 100;
    if (logins.length) {
      const weakSet = new Set(weak.map((w) => w.item.id));
      const reusedSet = new Set(reusedGroups.flat().map((i) => i.id));
      const oldSet = new Set(old.map((i) => i.id));
      const insecureSet = new Set(insecure.map((i) => i.id));
      const no2faSet = new Set(no2fa.map((i) => i.id));
      let penalty = 0; // each login can lose at most 1 point
      for (const it of logins) {
        penalty += Math.min(1, (weakSet.has(it.id) ? 0.9 : 0) + (reusedSet.has(it.id) ? 0.7 : 0) + (insecureSet.has(it.id) ? 0.4 : 0) + (oldSet.has(it.id) ? 0.2 : 0) + (no2faSet.has(it.id) ? 0.1 : 0));
      }
      score = Math.max(0, Math.round(100 * (1 - penalty / logins.length)));
    }
    return { total: logins.length, weak, reusedGroups, reusedCount, old, insecure, no2fa, score };
  }

  async function sha1Hex(text) {
    return hex(new Uint8Array(await g.crypto.subtle.digest('SHA-1', enc.encode(text)))).toUpperCase();
  }

  /** Have I Been Pwned range API: only the first 5 hex chars of the SHA-1 hash leave the device. */
  async function checkBreaches(items, onProgress) {
    const logins = items.filter((i) => i.type === 'login' && !i.trashed && i.password);
    const cache = new Map();
    const out = new Map();
    let done = 0;
    for (const it of logins) {
      const h = await sha1Hex(it.password);
      const prefix = h.slice(0, 5);
      const suffix = h.slice(5);
      let text = cache.get(prefix);
      if (text == null) {
        const r = await fetch('https://api.pwnedpasswords.com/range/' + prefix, {
          headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', cache: 'no-store',
        });
        if (!r.ok) throw new Error('Breach service returned ' + r.status);
        text = await r.text();
        cache.set(prefix, text);
      }
      let count = 0;
      for (const line of text.split(/\r?\n/)) {
        const [s, c] = line.split(':');
        if (s === suffix) { count = parseInt(c, 10) || 0; break; }
      }
      if (count > 0) out.set(it.id, count);
      done++;
      if (onProgress) onProgress(done, logins.length);
    }
    return out;
  }

  VL.watchtower = { analyze, checkBreaches, OLD_DAYS };
})(globalThis);
