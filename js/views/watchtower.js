/* Vaultly — Watchtower page */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon } = VL.ui;
  const C = VL.comp;

  function scoreRing(score) {
    const el = h('div', { class: cx('score', score >= 80 ? 'is-good' : score >= 50 ? 'is-ok' : 'is-bad') });
    el.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="score__track" cx="60" cy="60" r="52"/><circle class="score__bar" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="100" stroke-dashoffset="' + (100 - score) + '"/></svg>';
    el.append(h('div', { class: 'score__num' }, h('b', null, String(score)), h('span', null, 'out of 100')));
    return el;
  }

  function section(app, o) {
    if (!o.items.length) return null;
    return h('details', { class: 'wt', open: true },
      h('summary', { class: 'wt__head' },
        h('span', { class: cx('wt__icon', 'is-' + o.tone) }, icon(o.icon, 18)),
        h('span', { class: 'wt__text' }, h('b', null, o.title), h('small', null, o.help)),
        h('span', { class: 'badge badge--' + o.tone }, String(o.items.length)),
        icon('chevronDown', 16)),
      h('div', { class: 'wt__list' }, o.items.map((x) => {
        const it = x.item || x;
        return h('button', { class: 'row', type: 'button', onClick: () => app.openItem(it.id) },
          C.avatar(it, 34),
          h('span', { class: 'row__main' }, h('span', { class: 'row__title' }, it.title || 'Untitled'),
            h('span', { class: 'row__sub' }, o.note ? o.note(x) : (it.username || VL.util.hostFromUrl((it.urls || [])[0]) || ''))),
          icon('chevronRight', 16));
      })));
  }

  function page(app) {
    const items = VL.vault.items();
    const r = VL.watchtower.analyze(items);
    const breaches = app.state.breaches;
    const compromised = breaches ? items.filter((i) => breaches.has(i.id) && !i.trashed) : [];
    const sec = [
      section(app, { title: 'Compromised passwords', help: 'Found in known data breaches — change these now.', icon: 'shieldAlert', tone: 'danger', items: compromised, note: (it) => 'Seen ' + breaches.get(it.id).toLocaleString() + ' times in breaches' }),
      section(app, { title: 'Reused passwords', help: 'The same password protects several accounts.', icon: 'copy', tone: 'danger', items: r.reusedGroups.flat(), note: (it) => 'Shared with ' + (r.reusedGroups.find((gr) => gr.includes(it)).length - 1) + ' other item(s)' }),
      section(app, { title: 'Weak passwords', help: 'Short or easy to guess.', icon: 'alert', tone: 'warn', items: r.weak, note: (x) => x.strength.label + ' · ' + Math.round(x.strength.bits) + ' bits' }),
      section(app, { title: 'Unsecured websites', help: 'These logins use http:// instead of https://.', icon: 'globe', tone: 'warn', items: r.insecure }),
      section(app, { title: 'Two-factor available', help: 'Add a one-time password to these logins.', icon: 'clock', tone: 'info', items: r.no2fa }),
      section(app, { title: 'Old passwords', help: 'Not changed in over a year. Rotate if the site was ever breached.', icon: 'history', tone: 'info', items: r.old, note: (it) => 'Changed ' + VL.util.timeAgo(it.pwChangedAt || it.created) }),
    ].filter(Boolean);

    const checkBtn = h('button', { class: 'btn', type: 'button', onClick: () => runCheck(app, checkBtn) }, icon('shieldCheck', 16), breaches ? 'Check again' : 'Check for breaches');

    return h('div', { class: 'page__inner' },
      h('header', { class: 'page__head' }, h('div', null, h('h1', { class: 'page__title' }, 'Watchtower'),
        h('p', { class: 'page__sub' }, 'Security checks run on your device. Your passwords never leave it.'))),
      h('div', { class: 'card card--pad wt-summary' },
        scoreRing(r.score),
        h('div', { class: 'wt-summary__text' },
          h('h2', null, r.total === 0 ? 'Nothing to check yet' : r.score >= 80 ? 'Looking good' : r.score >= 50 ? 'Room for improvement' : 'Needs attention'),
          h('p', null, r.total === 0 ? 'Add some logins and Watchtower will analyse them.' : 'Based on ' + r.total + ' login' + (r.total === 1 ? '' : 's') + ': ' + r.weak.length + ' weak, ' + r.reusedCount + ' reused, ' + r.insecure.length + ' on http, ' + r.no2fa.length + ' without 2FA.'),
          h('div', { class: 'wt-summary__actions' }, checkBtn,
            h('span', { class: 'field__hint' }, breaches ? 'Last checked ' + VL.util.timeAgo(app.state.breachTime) + '.' : 'Uses the haveibeenpwned.com range API (k-anonymity).')))),
      sec.length ? sec : (r.total ? h('div', { class: 'card card--pad' }, C.emptyState({ icon: 'shieldCheck', title: 'No issues found', text: 'Your logins pass all checks.' })) : null));
  }

  async function runCheck(app, btn) {
    const ok = await VL.ui.confirmDialog({
      title: 'Check passwords for breaches?',
      message: 'For each password Vaultly computes a SHA-1 hash and sends only its first 5 characters to haveibeenpwned.com, which returns every matching suffix. The match happens on your device — the service never learns your passwords. This needs an internet connection.',
      confirmText: 'Run check',
    });
    if (!ok) return;
    btn.disabled = true;
    const label = btn.lastChild;
    try {
      app.state.breaches = await VL.watchtower.checkBreaches(VL.vault.items(), (d, n) => { label.textContent = 'Checking ' + d + '/' + n + '…'; });
      app.state.breachTime = Date.now();
      VL.ui.toast(app.state.breaches.size ? app.state.breaches.size + ' compromised password(s) found' : 'No known breaches found', { icon: app.state.breaches.size ? 'alert' : 'check' });
    } catch (e) {
      VL.ui.toast('Breach check failed: ' + e.message, { type: 'error', icon: 'alert' });
    }
    app.refresh();
  }

  VL.views.watchtower = { page };
})(globalThis);
