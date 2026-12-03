/* Vaultly — live one-time-code updates (counts down every code on screen) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const cache = new Map();
  let timer = null;
  let busy = false;

  async function codeFor(item, timeMs) {
    const t = item.totp;
    const period = t.period || 30;
    const key = item.id + ':' + VL.totp.counterAt(period, timeMs) + ':' + t.secret + ':' + (t.algo || '') + (t.digits || '');
    let c = cache.get(key);
    if (c == null) {
      c = await VL.totp.generate(t, timeMs);
      if (cache.size > 600) cache.clear();
      cache.set(key, c);
    }
    return c;
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      for (const n of document.querySelectorAll('[data-totp]')) {
        const item = VL.vault.getItem(n.dataset.totp);
        if (!item || !item.totp) continue;
        const period = item.totp.period || 30;
        const rem = VL.totp.remaining(period, now);
        let code;
        try { code = await codeFor(item, now); } catch (e) { continue; }
        const c = n.querySelector('[data-code]');
        if (c) { const txt = VL.totp.formatCode(code); if (c.textContent !== txt) c.textContent = txt; }
        const s = n.querySelector('[data-secs]');
        if (s) s.textContent = String(Math.ceil(rem));
        const bar = n.querySelector('[data-ringbar]');
        if (bar) {
          const wrapped = n._rem != null && rem > n._rem;
          bar.style.transition = wrapped ? 'none' : '';
          bar.style.strokeDashoffset = String(100 * (1 - rem / period));
          n._rem = rem;
        }
        n.classList.toggle('is-low', rem <= 5);
        const nx = n.querySelector('[data-next]');
        if (nx) { try { nx.textContent = VL.totp.formatCode(await codeFor(item, now + period * 1000)); } catch (e) { /* ignore */ } }
      }
    } finally { busy = false; }
  }

  VL.live = {
    codeFor,
    start() { if (!timer) { timer = setInterval(tick, 500); tick(); } },
    stop() { clearInterval(timer); timer = null; cache.clear(); },
    refresh: tick,
  };
})(globalThis);
