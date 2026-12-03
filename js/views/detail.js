/* Vaultly — item detail pane */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon, put } = VL.ui;
  const C = VL.comp;
  const MASK = '••••••••••••';

  const text = (s, mono) => h('span', { class: cx('frow__text', mono && 'frow__text--mono') }, s);

  function largeType(value) {
    VL.ui.modal({ title: 'Large type', size: 'lg', body: h('div', { class: 'bigtype' }, C.colorize(value)) });
  }

  function secretRow(label, value, copyLabel) {
    let shown = false;
    const val = text(MASK, true);
    const eye = h('button', {
      class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Reveal ' + label.toLowerCase(), title: 'Reveal',
      onClick: () => {
        shown = !shown;
        val.replaceChildren(shown ? value : MASK);
        eye.replaceChildren(icon(shown ? 'eyeOff' : 'eye', 16));
      },
    }, icon('eye', 16));
    return C.frow({ label, children: val, actions: [eye, C.copyBtn(value, copyLabel || label + ' copied')] });
  }

  function passwordRow(item) {
    let shown = false;
    const val = text(MASK, true);
    const meter = C.strengthMeter();
    meter.set(item.password);
    const eye = h('button', {
      class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Reveal password', title: 'Reveal',
      onClick: () => {
        shown = !shown;
        val.replaceChildren(shown ? C.colorize(item.password) : MASK);
        eye.replaceChildren(icon(shown ? 'eyeOff' : 'eye', 16));
      },
    }, icon('eye', 16));
    const big = h('button', { class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Show in large type', title: 'Large type', onClick: () => largeType(item.password) }, icon('maximize', 16));
    return C.frow({ label: 'Password', children: [val, meter.el], actions: [eye, big, C.copyBtn(item.password, 'Password copied')] });
  }

  function totpRow(item) {
    const btn = h('button', {
      class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Copy one-time code', title: 'Copy code',
      onClick: async () => VL.ui.copy(await VL.live.codeFor(item, Date.now()), 'Code copied'),
    }, icon('copy', 16));
    return C.frow({ label: 'One-time password', children: C.totpWidget(item, 'detail'), actions: [btn] });
  }

  function urlRow(u) {
    const safe = VL.util.isHttpUrl(u);
    const node = safe
      ? h('a', { class: 'frow__link', href: VL.util.normalizeUrl(u), target: '_blank', rel: 'noopener noreferrer' }, u)
      : text(u);
    const acts = [C.copyBtn(u, 'Website copied')];
    if (safe) acts.unshift(h('a', { class: 'icon-btn icon-btn--sm', href: VL.util.normalizeUrl(u), target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open website', title: 'Open' }, icon('external', 16)));
    return C.frow({ label: 'Website', children: node, actions: acts });
  }

  function historyBlock(item) {
    if (!item.history || !item.history.length) return null;
    return h('details', { class: 'card card--details' },
      h('summary', null, icon('history', 16), 'Password history', h('span', { class: 'badge' }, String(item.history.length))),
      item.history.map((e) => {
        let shown = false;
        const val = text(MASK, true);
        const eye = h('button', { class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Reveal old password', onClick: () => { shown = !shown; val.replaceChildren(shown ? e.password : MASK); } }, icon('eye', 16));
        return C.frow({ label: 'Replaced ' + VL.util.timeAgo(e.replacedAt), children: val, actions: [eye, C.copyBtn(e.password, 'Old password copied')] });
      }));
  }

  function customFields(item) {
    const rows = (item.fields || []).filter((f) => f.label || f.value).map((f) => (f.secret
      ? secretRow(f.label || 'Field', f.value)
      : C.frow({ label: f.label || 'Field', children: text(f.value), actions: [C.copyBtn(f.value, (f.label || 'Field') + ' copied')] })));
    return rows.length ? h('section', { class: 'card' }, rows) : null;
  }

  function notesBlock(item) {
    if (!item.notes) return null;
    return h('section', { class: 'card' }, C.frow({ label: 'Notes', className: 'frow--notes', children: h('div', { class: 'notes' }, item.notes), actions: [C.copyBtn(item.notes, 'Notes copied')] }));
  }

  /* ---------- passkey ---------- */
  function step(n, title, mono) {
    return h('div', { class: 'step' }, h('span', { class: 'step__n' }, n), h('div', { class: 'step__text' }, h('b', null, title), mono ? h('code', { class: 'step__code' }, mono) : null));
  }

  async function testSignIn(app, item) {
    const pk = item.passkey;
    const challenge = VL.util.randomBytes(32);
    const origin = 'https://' + pk.rpId;
    const body = h('div', { class: 'stack' }, h('p', { class: 'modal__text' }, 'This runs a WebAuthn-style ceremony locally: a made-up website sends a challenge, your stored passkey signs it, and the site verifies the signature with the public key.'));
    VL.ui.modal({ title: 'Test passkey sign-in', size: 'md', body });
    try {
      const asr = await VL.passkeys.signAssertion(pk, challenge, origin);
      const res = await VL.passkeys.verifyAssertion(pk.publicKeyJwk, asr, { challenge, rpId: pk.rpId, origin });
      const short = (s) => (s.length > 64 ? s.slice(0, 64) + '…' : s);
      body.append(
        step('1', pk.rpId + ' sends a random challenge', short(VL.util.hex(challenge))),
        step('2', 'Vaultly signs it with the private key (ES256)', short(asr.response.signature)),
        step('3', pk.rpId + ' verifies the response', null),
        h('div', { class: 'checks' }, res.checks.map((c) => h('div', { class: cx('check-line', c[1] ? 'is-ok' : 'is-bad') }, icon(c[1] ? 'check' : 'x', 16), c[0]))),
        h('div', { class: cx('banner', res.ok ? 'banner--ok' : 'banner--bad') }, icon(res.ok ? 'shieldCheck' : 'shieldAlert', 18), res.ok ? 'Signed in — the site accepted your passkey.' : 'Verification failed.'));
      if (res.ok) {
        const cur = VL.vault.getItem(item.id);
        await VL.vault.saveItem(Object.assign({}, cur, { passkey: Object.assign({}, cur.passkey, { lastUsedAt: Date.now() }) }));
        app.refresh();
      }
    } catch (e) {
      body.append(h('div', { class: 'banner banner--bad' }, e.message));
    }
  }

  function passkeyBlock(app, item) {
    const pk = item.passkey;
    if (!pk) return h('section', { class: 'card card--pad' }, C.emptyState({ icon: 'fingerprint', title: 'No credential stored', text: 'Edit this item to create a passkey.' }));
    const fp = text('…', true);
    VL.passkeys.fingerprint(pk).then((v) => { fp.textContent = v; });
    const cid = pk.credentialId.length > 28 ? pk.credentialId.slice(0, 14) + '…' + pk.credentialId.slice(-10) : pk.credentialId;
    return [
      h('section', { class: 'card' },
        urlRow(pk.rpId),
        item.username ? C.frow({ label: 'Username', children: text(item.username), actions: [C.copyBtn(item.username, 'Username copied')] }) : null,
        pk.displayName && pk.displayName !== item.username ? C.frow({ label: 'Display name', children: text(pk.displayName) }) : null,
        C.frow({ label: 'Credential ID', children: text(cid, true), actions: [C.copyBtn(pk.credentialId, 'Credential ID copied')] }),
        C.frow({ label: 'Key fingerprint', children: fp }),
        C.frow({ label: 'Algorithm', children: text('ES256 · ECDSA P-256 + SHA-256') }),
        C.frow({ label: 'Created', children: text(VL.util.fmtDateTime(pk.createdAt)) }),
        C.frow({ label: 'Last used', children: text(pk.lastUsedAt ? VL.util.fmtDateTime(pk.lastUsedAt) : 'Never') })),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn--primary', type: 'button', onClick: () => testSignIn(app, item) }, icon('fingerprint', 16), 'Test sign-in'),
        h('button', { class: 'btn', type: 'button', onClick: () => VL.ui.copy(JSON.stringify(pk.publicKeyJwk), 'Public key copied') }, icon('copy', 16), 'Copy public key')),
      h('div', { class: 'banner banner--info' }, icon('info', 18), h('span', null, 'This passkey is a standards-format credential that lives, encrypted, in your vault. A browser extension would be needed to offer it to other websites automatically.')),
    ];
  }

  /* ---------- authenticator ---------- */
  function totpBlock(app, item) {
    const t = item.totp;
    if (!t) return h('section', { class: 'card card--pad' }, C.emptyState({ icon: 'clock', title: 'No secret stored', text: 'Edit this item to add a setup key.' }));
    return [
      h('section', { class: 'card totp-hero' },
        h('div', { class: 'totp-hero__top' }, h('span', { class: 'totp-hero__issuer' }, t.issuer || item.title), t.account ? h('span', { class: 'totp-hero__account' }, t.account) : null),
        C.totpWidget(item, 'detail'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: async () => VL.ui.copy(await VL.live.codeFor(item, Date.now()), 'Code copied') }, icon('copy', 16), 'Copy code'))),
      h('section', { class: 'card' },
        secretRow('Setup key', t.secret, 'Setup key copied'),
        C.frow({ label: 'Algorithm', children: h('span', { class: 'chips' }, h('span', { class: 'chip' }, t.algo || 'SHA1'), h('span', { class: 'chip' }, (t.digits || 6) + ' digits'), h('span', { class: 'chip' }, (t.period || 30) + 's')) }),
        C.frow({ label: 'otpauth link', children: text('otpauth://totp/…', true), actions: [h('button', { class: 'icon-btn icon-btn--sm', type: 'button', 'aria-label': 'Copy otpauth link', onClick: () => VL.ui.copy(VL.totp.buildURI(t, item.title), 'Link copied') }, icon('copy', 16))] })),
    ];
  }

  function render(app, item) {
    const vault = VL.vault.vaults().find((v) => v.id === item.vaultId);
    const actions = h('div', { class: 'dhead__actions' });
    if (!item.trashed) {
      actions.append(
        h('button', { class: cx('icon-btn', item.favorite && 'is-on'), type: 'button', 'aria-pressed': String(!!item.favorite), 'aria-label': item.favorite ? 'Remove from favorites' : 'Add to favorites', title: 'Favorite', onClick: () => app.toggleFav(item.id) }, icon(item.favorite ? 'starFill' : 'star')),
        h('button', { class: 'btn', type: 'button', onClick: () => app.edit(item.id) }, icon('edit', 16), h('span', { class: 'btn__text' }, 'Edit')));
      const more = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'More actions', title: 'More', onClick: () => {
        const others = VL.vault.vaults().filter((v) => v.id !== item.vaultId);
        VL.ui.menu(more, [
          item.type !== 'passkey' ? { label: 'Duplicate', icon: 'copy', onClick: () => app.duplicate(item.id) } : null,
          ...others.map((v) => ({ label: 'Move to ' + v.name, icon: 'folder', onClick: () => app.move(item.id, v.id) })),
          { sep: true },
          { label: 'Move to Trash', icon: 'trash', danger: true, onClick: () => app.trash(item.id) },
        ]);
      } }, icon('more'));
      actions.append(more);
    }

    const head = h('header', { class: 'dhead' },
      h('button', { class: 'icon-btn only-mobile', type: 'button', 'aria-label': 'Back to list', onClick: () => app.back() }, icon('arrowLeft')),
      C.avatar(item, 56),
      h('div', { class: 'dhead__text' },
        h('h1', { class: 'dhead__title' }, item.title || 'Untitled'),
        h('div', { class: 'chips' }, h('span', { class: 'chip' }, icon(C.TYPE_ICON[item.type], 13), C.TYPE_LABEL[item.type]), h('span', { class: 'chip' }, icon('folder', 13), vault ? vault.name : 'Vault'))),
      actions);

    const body = h('div', { class: 'dbody' });
    if (item.trashed) {
      const left = Math.max(0, VL.vault.TRASH_DAYS - Math.floor((Date.now() - item.trashed) / 86400000));
      body.append(h('div', { class: 'banner banner--warn' }, icon('trash', 18), h('span', { class: 'banner__grow' }, 'In the trash — deleted automatically in ' + left + ' day' + (left === 1 ? '' : 's') + '.'),
        h('button', { class: 'btn btn--sm', type: 'button', onClick: () => app.restore(item.id) }, icon('undo', 14), 'Restore'),
        h('button', { class: 'btn btn--sm btn--danger', type: 'button', onClick: () => app.purge(item.id) }, 'Delete forever')));
    }

    if (item.type === 'login') {
      const rows = [];
      if (item.username) rows.push(C.frow({ label: 'Username', children: text(item.username), actions: [C.copyBtn(item.username, 'Username copied')] }));
      if (item.password) rows.push(passwordRow(item));
      if (item.totp) rows.push(totpRow(item));
      (item.urls || []).filter((u) => u && u.trim()).forEach((u) => rows.push(urlRow(u)));
      put(body, rows.length ? h('section', { class: 'card' }, rows) : null, notesBlock(item), customFields(item), historyBlock(item));
    } else if (item.type === 'passkey') {
      put(body, passkeyBlock(app, item), notesBlock(item), customFields(item));
    } else if (item.type === 'totp') {
      put(body, totpBlock(app, item), notesBlock(item), customFields(item));
    } else {
      put(body, notesBlock(item) || h('section', { class: 'card card--pad' }, h('p', { class: 'muted' }, 'This note is empty.')), customFields(item));
    }
    body.append(h('footer', { class: 'dmeta' },
      h('span', null, 'Modified ' + VL.util.fmtDateTime(item.updated)), h('span', null, 'Created ' + VL.util.fmtDateTime(item.created))));
    return h('article', { class: 'detail' }, head, body);
  }

  VL.views.detail = { render, largeType };
})(globalThis);
