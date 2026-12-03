/* Vaultly — shared view components */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon } = VL.ui;

  const TYPE_LABEL = { login: 'Login', passkey: 'Passkey', totp: 'Authenticator', note: 'Secure Note' };
  const TYPE_ICON = { login: 'key', passkey: 'fingerprint', totp: 'clock', note: 'note' };

  function avatar(item, size) {
    size = size || 40;
    const seed = (item.type === 'passkey' && item.passkey && item.passkey.rpId) || item.title || '?';
    const el = h('span', { class: 'avatar', style: { '--hue': String(VL.util.hashHue(String(seed).toLowerCase())), '--size': size + 'px' } });
    if (item.type === 'note') el.append(icon('note', Math.round(size * 0.5)));
    else el.append(VL.util.initials(item.title || seed));
    return el;
  }

  function strengthMeter() {
    const label = h('span', { class: 'meter__label' });
    const bars = h('div', { class: 'meter__bars', 'data-score': '0' }, h('i'), h('i'), h('i'), h('i'), h('i'));
    const el = h('div', { class: 'meter is-empty' }, bars, label);
    function set(pw) {
      if (!pw) { bars.dataset.score = '0'; label.textContent = ''; el.classList.add('is-empty'); el.title = ''; return; }
      const s = VL.strength.estimate(pw);
      el.classList.remove('is-empty');
      bars.dataset.score = String(s.score);
      label.textContent = s.label + ' · ' + Math.round(s.bits) + ' bits';
      el.title = s.hints.join(' ');
    }
    return { el, set };
  }

  function passwordInput(o) {
    o = o || {};
    const input = h('input', {
      class: 'input input--mono', type: 'password', id: o.id, value: o.value || '', placeholder: o.placeholder || '',
      autocomplete: o.autocomplete || 'new-password', spellcheck: false, autocapitalize: 'off', autofocus: o.autofocus,
    });
    const eye = h('button', {
      type: 'button', class: 'icon-btn icon-btn--sm', 'aria-label': 'Show password', title: 'Show password',
      onClick: () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        eye.replaceChildren(icon(show ? 'eyeOff' : 'eye', 16));
        eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        eye.title = show ? 'Hide password' : 'Show password';
      },
    }, icon('eye', 16));
    const wrap = h('div', { class: 'input-wrap' }, input, h('div', { class: 'input-adorn' }, o.extra || null, eye));
    if (o.onInput) input.addEventListener('input', () => o.onInput(input.value));
    return { el: wrap, input };
  }

  /** Colour digits and symbols so a password is easy to read aloud / transcribe. */
  function colorize(text) {
    const frag = document.createDocumentFragment();
    for (const ch of String(text)) {
      const cls = /[0-9]/.test(ch) ? 'ch-d' : /[A-Za-z]/.test(ch) ? '' : 'ch-s';
      frag.append(h('span', { class: cls }, ch));
    }
    return frag;
  }

  function ring() {
    const wrap = h('span', { class: 'ring' });
    wrap.innerHTML = '<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ring__track" cx="18" cy="18" r="15.5"/><circle class="ring__bar" data-ringbar cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>';
    wrap.append(h('span', { class: 'ring__secs', 'data-secs': '' }, ''));
    return wrap;
  }

  /** Live one-time-code widget; values are filled in by VL.live. */
  function totpWidget(item, size) {
    const kids = [h('span', { class: 'totp__code', 'data-code': '' }, '••• •••'), ring()];
    if (size === 'detail') kids.push(h('span', { class: 'totp__next' }, 'Next: ', h('b', { 'data-next': '' }, '——')));
    return h('span', { class: cx('totp', 'totp--' + size), 'data-totp': item.id }, kids);
  }

  function frow(o) {
    return h('div', { class: cx('frow', o.className) },
      h('div', { class: 'frow__main' }, h('div', { class: 'frow__label' }, o.label), h('div', { class: 'frow__value' }, o.children)),
      h('div', { class: 'frow__actions' }, o.actions || null));
  }
  function copyBtn(getText, label) {
    return h('button', {
      type: 'button', class: 'icon-btn icon-btn--sm', 'aria-label': 'Copy ' + (label || ''), title: 'Copy',
      onClick: (e) => { e.stopPropagation(); VL.ui.copy(typeof getText === 'function' ? getText() : getText, (label || 'Copied')); },
    }, icon('copy', 16));
  }

  function emptyState(o) {
    return h('div', { class: 'empty' },
      h('div', { class: 'empty__icon' }, icon(o.icon || 'vault', 28)),
      h('h3', { class: 'empty__title' }, o.title),
      o.text ? h('p', { class: 'empty__text' }, o.text) : null,
      o.actions ? h('div', { class: 'empty__actions' }, o.actions) : null);
  }

  function field(label, control, hint, id) {
    return h('label', { class: 'field', for: id }, h('span', { class: 'field__label' }, label), control,
      hint ? h('span', { class: 'field__hint' }, hint) : null);
  }

  function switchEl(checked, onChange, labelText, hint) {
    const input = h('input', { type: 'checkbox', checked: !!checked, class: 'switch__input', onChange: () => onChange(input.checked) });
    return h('label', { class: 'switch-row' },
      h('span', { class: 'switch-row__text' }, h('span', { class: 'switch-row__label' }, labelText), hint ? h('span', { class: 'switch-row__hint' }, hint) : null),
      h('span', { class: 'switch' }, input, h('span', { class: 'switch__track' })));
  }

  function segmented(options, value, onChange, label) {
    const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label || null });
    const btns = options.map((o) => h('button', {
      type: 'button', class: 'seg__btn', 'aria-pressed': String(o.value === value),
      onClick: () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === o.value))); onChange(o.value); },
    }, o.icon ? icon(o.icon, 15) : null, o.label));
    wrap.append(...btns);
    return wrap;
  }

  /** Printable Emergency Kit (DOM version; styled by .kit rules in views.css). */
  function emergencyKit() {
    const a = VL.vault.current();
    const box = (label, val, cls) => h('div', { class: 'kit__box' }, h('div', { class: 'kit__label' }, label), cls === 'line' ? h('div', { class: 'kit__line' }) : h('div', { class: 'kit__val' }, val));
    return h('div', { class: 'kit' },
      h('h1', null, 'Vaultly Emergency Kit'), h('p', { class: 'kit__sub' }, 'Generated ' + new Date().toLocaleDateString()),
      box('Name', a.name), box('Email', a.email), box('Secret Key', VL.vault.getSecretKey() || ''),
      box('Master password (write it here by hand)', '', 'line'),
      h('ol', null, h('li', null, 'Keep this page somewhere safe, away from your computer.'),
        h('li', null, 'You need your Secret Key and master password to sign in on a new device.'),
        h('li', null, 'Nobody can recover them for you.')));
  }

  VL.comp = { emergencyKit, TYPE_LABEL, TYPE_ICON, avatar, strengthMeter, passwordInput, colorize, totpWidget, ring, frow, copyBtn, emptyState, field, switchEl, segmented };
})(globalThis);
